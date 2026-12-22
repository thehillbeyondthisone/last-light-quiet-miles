import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Mesh,InstancedMesh,BoxGeometry,MeshBasicNodeMaterial,PerspectiveCamera,BackSide,FrontSide,DoubleSide,QuadMesh,Vector2} from 'three/webgpu';
import {createStartupPreparation,collectStartupVariants,prepareStartupScene,prepareStartupPostFilters} from '../src/z31/startupCompile.js';

function harness({supported=true}={}){
  const queued=[],calls=[];
  const backend={isWebGLBackend:true,parallel:supported?{}:null,
    createRenderPipeline(object,promises){
      calls.push({object,promises,receiver:this});
      if(this.parallel&&Array.isArray(promises)){
        const link={object};link.promise=new Promise((resolve,reject)=>Object.assign(link,{resolve,reject}));
        queued.push(link);promises.push(link.promise);
      }
    }};
  return {renderer:{backend},queued,calls,original:backend.createRenderPipeline};
}

test('submits all warmup links before waiting, and restores the hook before completion',async()=>{
  const h=harness(),preparation=createStartupPreparation();let submitted=false,finished=false;
  const request=preparation.compile(h.renderer,async()=>{
    for(const name of ['canvas','reflection','beauty']){
      const caller=[];h.renderer.backend.createRenderPipeline(name,caller);
      assert.equal(caller.length,0,'compileAsync may submit the next program without awaiting this link');
      await Promise.all(caller);
    }
    submitted=true;return 42;
  }).then(value=>{finished=true;return value;});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(submitted,true);assert.equal(finished,false);assert.equal(h.queued.length,3);
  assert.equal(h.renderer.backend.createRenderPipeline,h.original);
  assert.equal(preparation.diagnostics().shaders.pending,3);
  for(const link of h.queued)link.resolve();
  assert.equal(await request,42);
  assert.deepEqual(h.calls.map(call=>call.receiver),[h.renderer.backend,h.renderer.backend,h.renderer.backend]);
  assert.equal(preparation.diagnostics().shaders.status,'ready');
  assert.equal(preparation.diagnostics().shaders.completed,3);assert.equal(preparation.diagnostics().shaders.pending,0);
});

test('live rendering and unsupported backends retain their original promise behavior',async()=>{
  const h=harness({supported:false}),preparation=createStartupPreparation();
  await preparation.compile(h.renderer,async()=>{
    assert.equal(h.renderer.backend.createRenderPipeline,h.original);
    h.renderer.backend.createRenderPipeline('without KHR',[]);
  });
  assert.equal(preparation.diagnostics().shaders.supported,false);
  const supported=harness();
  await preparation.compile(supported.renderer,async()=>supported.renderer.backend.createRenderPipeline('live',null));
  assert.equal(supported.calls[0].promises,null);assert.equal(supported.queued.length,0);
});

test('CPU preparation failures drain submitted work and restore the backend',async()=>{
  const h=harness(),preparation=createStartupPreparation();
  const request=preparation.compile(h.renderer,async()=>{
    h.renderer.backend.createRenderPipeline('first',[]);throw new Error('node build failed');
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.renderer.backend.createRenderPipeline,h.original);
  h.queued[0].resolve();
  await assert.rejects(request,/node build failed/);
  assert.equal(preparation.diagnostics().shaders.status,'failed');
  assert.equal(preparation.diagnostics().shaders.pending,0);
});

test('driver failures reject preparation without leaving hooks or pending diagnostics',async()=>{
  const h=harness(),preparation=createStartupPreparation();
  const request=preparation.compile(h.renderer,async()=>h.renderer.backend.createRenderPipeline('bad',[]));
  h.queued[0].reject(new Error('link failed'));
  await assert.rejects(request,/link failed/);
  assert.equal(h.renderer.backend.createRenderPipeline,h.original);
  assert.equal(preparation.diagnostics().shaders.pending,0);
});

test('sequential warm cameras refresh the shared scene hash without fake render calls',async()=>{
  const h=harness(),preparation=createStartupPreparation(),scene={isScene:true},lights={};
  let cached,invalidations=0;const keys=[];
  h.renderer.info={calls:12};h.renderer.lighting={getNode:()=>lights};
  h.renderer._nodes={callHashCache:{delete(chain){assert.deepEqual(chain,[scene,lights]);cached=undefined;invalidations++;}}};
  const originalCompile=h.renderer.compileAsync=async(root,camera,targetScene)=>{
    // Reproduces NodeManager's once-per-render-call memoization even while the
    // same scene LightsNode is reconfigured by different camera layer masks.
    if(!cached)cached={callId:h.renderer.info.calls,key:camera.lightCount};
    keys.push(cached.key);
  };
  await preparation.compile(h.renderer,async()=>{
    await h.renderer.compileAsync({}, {lightCount:8},scene);
    await h.renderer.compileAsync({}, {lightCount:0},scene);
    await h.renderer.compileAsync(scene,{lightCount:8});
  });
  assert.deepEqual(keys,[8,0,8]);assert.equal(invalidations,3);assert.equal(h.renderer.info.calls,12);
  assert.equal(h.renderer.compileAsync,originalCompile);
});

test('phase measurements distinguish successful and failed startup work',async()=>{
  let clock=10;const preparation=createStartupPreparation({now:()=>clock});
  assert.equal(await preparation.measure('assets',async()=>{clock=35;return 'loaded';}),'loaded');
  clock=40;
  await assert.rejects(preparation.measure('weather',async()=>{clock=70;throw new Error('missing asset');}),/missing asset/);
  assert.deepEqual(preparation.diagnostics().phases,[
    {name:'assets',atMs:0,milliseconds:25,status:'ready'},
    {name:'weather',atMs:30,milliseconds:30,status:'failed'},
  ]);
});

test('scene representatives preserve instancing, geometry features and camera layers',()=>{
  const scene=new Group(),geometry=new BoxGeometry(),material=new MeshBasicNodeMaterial();
  const normal=new Mesh(geometry,material),repeat=new Mesh(geometry,material),instanced=new InstancedMesh(geometry,material,2);
  const layered=new Mesh(geometry,material);layered.layers.set(5);
  const hidden=new Group();hidden.visible=false;hidden.add(new Mesh(geometry,new MeshBasicNodeMaterial()));
  scene.add(normal,repeat,instanced,layered,hidden);
  assert.deepEqual(collectStartupVariants(scene),[normal,instanced,layered]);
  scene.traverse(object=>{if(object.isInstancedMesh)object.dispose();});geometry.dispose();material.dispose();hidden.children[0].material.dispose();
});

test('core preparation compiles real objects sequentially in each actual attachment without rendering dependencies',async()=>{
  const scene=new Group(),camera=new PerspectiveCamera(),geometry=new BoxGeometry(),material=new MeshBasicNodeMaterial();
  const mesh=new Mesh(geometry,material);scene.add(mesh);const before=new Group();before.add(scene);
  const originalTarget={},originalMRT={},heightTarget={},heightMaterial={},originalFog={},originalBackground={};
  scene.fog=originalFog;scene.background=originalBackground;scene.overrideMaterial=null;
  let target=originalTarget,mrt=originalMRT,inFlight=0,updates=0;
  const updateBefore=()=>updates++,updateAfter=()=>updates++,getContext=()=>{};
  const calls=[],renderer={xr:{enabled:true},_nodes:{updateBefore,updateAfter},_renderContexts:{get:getContext},
    getRenderTarget:()=>target,setRenderTarget:value=>target=value,getMRT:()=>mrt,setMRT:value=>mrt=value,
    async compileAsync(object,view,actualScene){
      assert.equal(++inFlight,1);renderer._nodes.updateBefore();
      calls.push({object,view,actualScene,target,mrt,override:scene.overrideMaterial,fog:scene.fog});
      assert.equal(object.frustumCulled,false);assert.equal(object.parent,scene);await Promise.resolve();inFlight--;
    }};
  const stages=[];
  const result=await prepareStartupScene({renderer,scene,camera,onAttachment:(...args)=>stages.push(args),attachments:[
    {name:'canvas',target:null},{name:'height',target:heightTarget,overrideMaterial:heightMaterial,fog:null,background:null,depth:1},
  ]});
  assert.deepEqual(stages,[['canvas',0,2],['height',1,2]]);
  assert.deepEqual(result,[{name:'canvas',variants:1},{name:'height',variants:1}]);
  assert.equal(calls[0].actualScene,scene);assert.equal(calls[0].target,null);
  assert.equal(calls[1].target,heightTarget);assert.equal(calls[1].override,heightMaterial);assert.equal(calls[1].fog,null);
  assert.equal(target,originalTarget);assert.equal(mrt,originalMRT);assert.equal(renderer.xr.enabled,true);
  assert.equal(scene.overrideMaterial,null);assert.equal(scene.fog,originalFog);assert.equal(scene.background,originalBackground);
  assert.equal(mesh.frustumCulled,true);assert.equal(scene.parent,before);assert.equal(updates,0);
  assert.equal(renderer._nodes.updateBefore,updateBefore);assert.equal(renderer._nodes.updateAfter,updateAfter);
  assert.equal(renderer._renderContexts.get,getContext);geometry.dispose();material.dispose();
});

test('failed core preparation restores all attachments, object and node update state',async()=>{
  const scene=new Group(),camera=new PerspectiveCamera(),geometry=new BoxGeometry(),material=new MeshBasicNodeMaterial();
  const mesh=new Mesh(geometry,material);scene.add(mesh);const updateBefore=()=>{},updateAfter=()=>{},getContext=()=>{};
  const savedTarget={},savedMRT={};let target=savedTarget,mrt=savedMRT;
  const renderer={xr:{enabled:true},_nodes:{updateBefore,updateAfter},_renderContexts:{get:getContext},
    getRenderTarget:()=>target,setRenderTarget:value=>target=value,getMRT:()=>mrt,setMRT:value=>mrt=value,
    compileAsync:async()=>{throw new Error('core build failed');}};
  await assert.rejects(prepareStartupScene({renderer,scene,camera,attachments:[{name:'broken',target:{},fog:null,overrideMaterial:{},depth:1}]}),/core build failed/);
  assert.equal(target,savedTarget);assert.equal(mrt,savedMRT);assert.equal(renderer.xr.enabled,true);assert.equal(mesh.frustumCulled,true);
  assert.equal(renderer._nodes.updateBefore,updateBefore);assert.equal(renderer._nodes.updateAfter,updateAfter);assert.equal(renderer._renderContexts.get,getContext);
  geometry.dispose();material.dispose();
});

test('transparent sides compile while selected with independent real back/front pass caches',async()=>{
  const scene=new Group(),camera=new PerspectiveCamera(),geometry=new BoxGeometry();
  const material=new MeshBasicNodeMaterial({transparent:true,side:DoubleSide}),mesh=new Mesh(geometry,material);scene.add(mesh);
  const calls=[],get=(object,material,scene,camera,lights,context,clipping,pass)=>calls.push({side:material.side,pass,forceSinglePass:material.forceSinglePass});
  let target=null,mrt=null;
  const renderer={xr:{enabled:true},_objects:{get},getRenderTarget:()=>target,setRenderTarget:v=>target=v,getMRT:()=>mrt,setMRT:v=>mrt=v,
    async compileAsync(object,camera,scene){renderer._objects.get(object,material,scene,camera);await Promise.resolve();assert.notEqual(material.side,DoubleSide);}};
  await prepareStartupScene({renderer,scene,camera,attachments:[{name:'water',target:null}]});
  assert.deepEqual(calls,[{side:BackSide,pass:'backSide',forceSinglePass:false},{side:FrontSide,pass:'default',forceSinglePass:false}]);
  assert.equal(material.side,DoubleSide);assert.equal(renderer._objects.get,get);geometry.dispose();material.dispose();
});

test('post preparation finishes RTT graphs before final bloom materials without advancing their state',async()=>{
  const material=name=>{const material=new MeshBasicNodeMaterial();material.name=name;return material;};
  const rttMaterial=material('RTT'),bright=material('bright'),blur=material('blur'),composite=material('composite');
  const texture={},direction=new Vector2(0,1);blur.colorTexture={value:texture};blur.direction={value:direction};
  const rtt={isRTTNode:true,_quadMesh:new QuadMesh(rttMaterial),_rttNode:{},renderTarget:{texture:{}},textureNeedsUpdate:true};
  const bloom={_highPassFilterMaterial:bright,_separableBlurMaterials:[blur],_compositeMaterial:composite,_nMips:1,
    _renderTargetBright:{texture:{}},_renderTargetsHorizontal:[{texture:{}}],_renderTargetsVertical:[{texture:{}}]};
  const dependencies=new Set([bloom,rtt]),calls=[];let target=null,mrt=null;
  const renderer={xr:{enabled:true},getRenderTarget:()=>target,setRenderTarget:v=>target=v,getMRT:()=>mrt,setMRT:v=>mrt=v,
    compileAsync:async object=>{calls.push(object.material.name);}};
  await prepareStartupPostFilters({renderer,dependencies});
  assert.deepEqual(calls,['RTT','bright','blur','composite']);assert.equal(rttMaterial.fragmentNode,rtt._rttNode);
  assert.equal(rtt.textureNeedsUpdate,true);assert.equal(blur.colorTexture.value,texture);assert.deepEqual(direction.toArray(),[0,1]);
  for(const m of [rttMaterial,bright,blur,composite])m.dispose();
});
