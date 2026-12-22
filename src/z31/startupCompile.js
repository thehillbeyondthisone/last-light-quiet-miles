import {BackSide,FrontSide,DoubleSide,QuadMesh,Vector2} from 'three/webgpu';

// Three r185's compileAsync() yields between objects, but also waits for each
// program to finish linking before it submits the next one. Keep those CPU
// yields and compile calls sequential; let KHR_parallel_shader_compile overlap
// the GPU work, then wait for every program before the drive becomes ready.
export function createStartupPreparation({now=()=>performance.now()}={}){
  const startedAt=now(),phases=[];
  let active=false;
  const shaders={supported:false,status:'idle',submitted:0,completed:0,pending:0,
    submissionMs:0,completionWaitMs:0,totalMs:0};

  function begin(name){
    const start=now(),phase={name,atMs:start-startedAt,milliseconds:0,status:'running'};
    phases.push(phase);
    return (status='ready')=>{
      if(phase.status!=='running')return;
      phase.status=status;phase.milliseconds=now()-start;
    };
  }

  async function measure(name,operation){
    const finish=begin(name);
    try{const result=await operation();finish();return result;}
    catch(error){finish('failed');throw error;}
  }

  async function compile(renderer,operation){
    if(active)throw new Error('Startup shader preparation is already running');
    active=true;
    const backend=renderer.backend,original=backend.createRenderPipeline;
    const originalCompile=renderer.compileAsync;
    const supported=!!(backend.isWebGLBackend&&backend.parallel&&original);
    const promises=[],start=now();
    Object.assign(shaders,{supported,status:'submitting',submitted:0,completed:0,pending:0,
      submissionMs:0,completionWaitMs:0,totalMs:0});
    let result,failure,failed=false;
    if(originalCompile){
      renderer.compileAsync=function(root,camera,targetScene){
        const actualScene=root.isScene?root:targetScene?.isScene?targetScene:null;
        // NodeManager hashes lights/environment/fog once per info.calls. r185
        // increments that counter for render(), but not compileAsync(). The
        // scene's shared LightsNode changes between driver and weather layers;
        // a stale hash disposes perfectly warmed programs on the first frame.
        // Invalidate only that memoized hash before preparing the next view.
        if(actualScene&&renderer._nodes?.callHashCache&&renderer.lighting?.getNode){
          renderer._nodes.callHashCache.delete([actualScene,renderer.lighting.getNode(actualScene)]);
        }
        return originalCompile.call(this,root,camera,targetScene);
      };
    }
    if(supported){
      backend.createRenderPipeline=function(renderObject,callerPromises){
        // Live render() pipelines and unsupported backends keep their original
        // behavior. Only compileAsync's explicit promise arrays are diverted.
        if(!Array.isArray(callerPromises))return original.call(this,renderObject,callerPromises);
        const first=promises.length;
        const value=original.call(this,renderObject,promises);
        for(let i=first;i<promises.length;i++){
          shaders.submitted++;shaders.pending++;
          // Attach a rejection handler immediately, even if a later CPU build
          // fails before the final drain. The original promises stay intact.
          promises[i].then(()=>{shaders.completed++;shaders.pending--;},()=>{shaders.pending--;});
        }
        return value;
      };
    }
    try{result=await operation();}
    catch(error){failure=error;failed=true;}
    finally{
      // No patched backend method remains installed while waiting or drawing.
      if(supported)backend.createRenderPipeline=original;
      if(originalCompile)renderer.compileAsync=originalCompile;
      shaders.submissionMs=now()-start;
    }
    const waitStart=now();shaders.status='waiting';
    try{
      const results=await Promise.allSettled(promises);
      const rejected=results.find(result=>result.status==='rejected');
      if(failed)throw failure;
      if(rejected)throw rejected.reason;
      shaders.status='ready';return result;
    }catch(error){shaders.status='failed';throw error;}
    finally{shaders.completionWaitMs=now()-waitStart;shaders.totalMs=now()-start;active=false;}
  }

  return {begin,measure,compile,diagnostics:()=>({
    phases:phases.map(phase=>({...phase})),shaders:{...shaders},
  })};
}

// Use original objects so skinning, instancing, material hooks, world matrices
// and the real scene's lights stay identical. Repeated city/cabin pieces need
// one representative per shader feature set, rather than thousands of yields.
export function collectStartupVariants(scene){
  const objects=[],keys=new Set();
  scene.traverseVisible(object=>{
    if(!object.material||!object.geometry)return;
    const materials=Array.isArray(object.material)?object.material:[object.material];
    const attributes=Object.entries(object.geometry.attributes).map(([name,a])=>
      `${name}:${a.itemSize}:${a.normalized}:${a.isInstancedBufferAttribute?1:0}`).sort();
    const morph=Object.entries(object.geometry.morphAttributes).map(([name,attributes])=>`${name}:${attributes.length}`).sort();
    const key=[materials.map(material=>material.uuid).join(','),object.type,object.layers.mask,
      !!object.isInstancedMesh,!!object.isBatchedMesh,!!object.isSkinnedMesh,!!object.geometry.isInstancedBufferGeometry,
      !!object.instanceColor,object.skeleton?.bones.length??0,object.geometry.morphTargetsRelative,
      attributes.join(','),morph.join(',')].join('|');
    if(keys.has(key))return;
    keys.add(key);objects.push(object);
  });
  return objects;
}

async function compileStartupObject({renderer,scene,object,camera,prepare}){
  const materials=Array.isArray(object.material)?object.material:[object.material];
  const double=scene.overrideMaterial?[]:materials.filter(material=>material.transparent&&material.side===DoubleSide&&!material.forceSinglePass);
  const compile=()=>prepare?prepare(object):renderer.compileAsync(object,camera,scene);
  const objects=renderer._objects,get=objects?.get;
  if(!double.length||!get)return compile();
  // r185 queues both transparent sides, then restores material.side before its
  // async builds run. Build each side explicitly while that side is selected,
  // using the real pass IDs so pending programs cannot dispose one another.
  const saved=double.map(material=>({material,side:material.side}));
  try{
    for(const [side,pass] of [[BackSide,'backSide'],[FrontSide,'default']]){
      for(const {material} of saved)material.side=side;
      objects.get=function(object,material,scene,camera,lights,context,clipping,passId){
        return get.call(this,object,material,scene,camera,lights,context,clipping,passId??pass);
      };
      await compile();
    }
  }finally{
    objects.get=get;
    for(const {material,side} of saved)material.side=side;
  }
}

export async function prepareStartupScene({renderer,scene,camera,attachments,objects=collectStartupVariants(scene),dependencies=new Set(),onAttachment}){
  const savedObjects=objects.map(object=>({object,frustumCulled:object.frustumCulled}));
  const nodes=renderer._nodes,updateBefore=nodes?.updateBefore,updateAfter=nodes?.updateAfter;
  const counts=[];
  // PassNode updateBefore renders its dependent scene even from compileAsync.
  // Prepare those attachments explicitly below; a compile-only pass must never
  // render, advance weather/history, or run nested synchronous material builds.
  if(nodes){nodes.updateBefore=object=>{
    for(const node of object?.getNodeBuilderState?.()?.updateBeforeNodes??[])dependencies.add(node);
  };nodes.updateAfter=()=>{};}
  try{
    scene.updateMatrixWorld(true);
    for(const {object} of savedObjects)object.frustumCulled=false;
    for(const attachment of attachments){
      onAttachment?.(attachment.name,counts.length,attachments.length);
      const target=renderer.getRenderTarget(),mrt=renderer.getMRT(),xrEnabled=renderer.xr.enabled;
      const override=scene.overrideMaterial,fog=scene.fog,background=scene.background;
      const contexts=renderer._renderContexts,getContext=contexts?.get;
      const view=attachment.camera??camera;
      let compiled=0;
      try{
        renderer.xr.enabled=false;
        renderer.setRenderTarget(attachment.target??null);renderer.setMRT(attachment.mrt??null);
        for(const property of ['overrideMaterial','fog','background']){
          if(Object.hasOwn(attachment,property))scene[property]=attachment[property];
        }
        if(contexts&&attachment.depth!==undefined){
          contexts.get=function(target,outputs,depth){
            return getContext.call(this,target,outputs,depth??attachment.depth);
          };
        }
        view.updateMatrixWorld(true);
        for(const object of objects){
          if(!object.layers.test(view.layers)||attachment.filter?.(object)===false)continue;
          await compileStartupObject({renderer,scene,object,camera:view,prepare:attachment.prepare});
          compiled++;
        }
        counts.push({name:attachment.name,variants:compiled});
      }finally{
        if(contexts)contexts.get=getContext;
        scene.overrideMaterial=override;scene.fog=fog;scene.background=background;
        renderer.setMRT(mrt);renderer.setRenderTarget(target);renderer.xr.enabled=xrEnabled;
      }
    }
  }finally{
    for(const {object,frustumCulled} of savedObjects)object.frustumCulled=frustumCulled;
    if(nodes){nodes.updateBefore=updateBefore;nodes.updateAfter=updateAfter;}
  }
  return counts;
}

// These are the actual materials/attachments created by pinned r185's TSL
// BloomNode and RTTNode. Compile their graphs without calling updateBefore(),
// which would draw and change frame/history state. RTT setup can rebuild Bloom
// materials, so finish all RTT graphs before submitting Bloom's final versions.
export async function prepareStartupPostFilters({renderer,dependencies}){
  const prepared=new Set(),counts=[];
  while(true){
    const node=[...dependencies].find(node=>node.isRTTNode&&!prepared.has(node));
    if(!node)break;
    prepared.add(node);
    if(node.autoResize&&renderer.getDrawingBufferSize){
      const size=renderer.getDrawingBufferSize(new Vector2()),scale=node.getResolutionScale();
      node.renderTarget.setSize(Math.floor(size.x*scale),Math.floor(size.y*scale));
    }
    const quad=node._quadMesh;
    quad.material.fragmentNode=node._rttNode;
    counts.push(...await prepareStartupScene({renderer,scene:quad,camera:quad.camera,objects:[quad],dependencies,
      attachments:[{name:'post texture conversion',target:node.renderTarget,depth:1}]}));
  }
  for(const node of dependencies){
    if(!node._highPassFilterMaterial||!node._separableBlurMaterials||!node._compositeMaterial)continue;
    const compile=async(material,target,name)=>{
      const quad=new QuadMesh(material);quad.name=`Startup / ${name}`;
      counts.push(...await prepareStartupScene({renderer,scene:quad,camera:quad.camera,objects:[quad],dependencies,
        attachments:[{name,target,depth:1}]}));
    };
    await compile(node._highPassFilterMaterial,node._renderTargetBright,'bloom bright areas');
    let input=node._renderTargetBright;
    for(let i=0;i<node._nMips;i++){
      const material=node._separableBlurMaterials[i],texture=material.colorTexture.value,direction=material.direction.value.clone();
      try{
        material.colorTexture.value=input.texture;material.direction.value.set(1,0);
        await compile(material,node._renderTargetsHorizontal[i],`bloom blur ${i}`);
      }finally{material.colorTexture.value=texture;material.direction.value.copy(direction);}
      input=node._renderTargetsVertical[i];
    }
    await compile(node._compositeMaterial,node._renderTargetsHorizontal[0],'bloom composite');
  }
  return counts;
}
