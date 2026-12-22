import * as THREE from 'three/webgpu';
import {uniform} from 'three/tsl';
import {createVisionPhaseMaterial} from '../tsl/visionPhase.js';
import {tempoMotionGain} from './visionPace.js';

const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:a));

// Continuous folded sheets share the road's footprint. Road/sky sheets meet
// their source plane at both longitudinal ends; side folds join the two planes.
// Rounded multiscale waves provide depth without sharp polygonal fold crests.
export function createVisionFieldGeometry({side=false,columns=36,rows=24}={}){
  const positions=[],uvs=[],roots=[],indices=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
    const u=i/columns,v=j/rows,x=u*2-1,z=v*2-1;
    const envelope=Math.sin(Math.PI*v)**2;
    let fold=0,weight=.5;
    for(let level=0;level<3;level++){
      const frequency=2**level;
      fold+=(.5-.5*Math.cos(((x*.73+z*.57)*frequency+level*.31)*Math.PI*2))*weight;weight*=.5;
    }
    if(side){
      const bend=Math.sin(u*Math.PI)*(.10+Math.sin(z*3.4+u*4)*.14)+fold*Math.sin(u*Math.PI)*.19;
      positions.push(1+bend,u,z);roots.push(Math.sin(Math.PI*u));
    }else{
      const height=envelope*(x*x*.40+fold*.30);
      positions.push(x,height,z);roots.push(height);
    }
    uvs.push(u,v);
    if(i&&j){const k=j*(columns+1)+i;indices.push(k-columns-2,k-columns-1,k,k-columns-2,k,k-1);}
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setAttribute('visionRoot',new THREE.Float32BufferAttribute(roots,1));
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
  geometry.userData.surface=side?'road-to-sky flank':'source-plane emergence';geometry.userData.recursionDepth=3;
  return geometry;
}

export function collectVisionVaultAnchors(road,{spacing=28}={}){
  const anchors=[];
  for(const segment of road?.layout?.segments??[]){
    let next=30;
    for(const p of segment.samples){
      if(p.distance<next||p.distance>segment.length-30||p.covered)continue;
      next=p.distance+spacing;
      anchors.push({x:p.x,y:p.y,z:p.z,heading:p.heading,pitch:p.pitch??0,width:segment.width,
        segmentId:segment.id,distance:p.distance,index:anchors.length});
    }
  }
  return anchors;
}

export function createVisionArchitecture({road,settings,journey,profile={},facades=[],milkdrop=null}){
  const root=new THREE.Group();root.name='Vision / road and sky fractal field';
  root.userData.collisionHeightIgnore=true;road?.frame?.add(root);
  const anchors=collectVisionVaultAnchors(road);
  const columns=anchors.length?anchors:facades.map((a,index)=>({...a,index,width:10,pitch:0,heading:Math.atan2(a.nx,a.nz)}));
  const capacity=Math.max(1,Math.floor(profile.visionArchitectureCount??4));
  const amount=uniform(0),energy=uniform(0),reach=uniform(profile.visionArchitectureDistance??190);
  const detail=uniform(profile.dmtFineDetail===false?0:1);
  const carPosition=uniform(new THREE.Vector3()),clock=journey.uniforms.clock;
  const opacity=clamp(profile.visionFieldOpacity??.28,0,.35);
  const materials=Array.from({length:3},(_,kind)=>createVisionPhaseMaterial({clock,amount,energy,reach,carPosition,detail,milkdrop,kind,opacity}));
  const coarse=profile.dmtFineDetail===false;
  const createSet=low=>[false,false,true].map(side=>createVisionFieldGeometry({side,
    columns:low?(profile.visionFieldLowColumns??20):(profile.visionFieldColumns??36),
    rows:low?(profile.visionFieldLowRows??14):(profile.visionFieldRows??24)}));
  const fullGeometry=createSet(coarse),lowGeometry=coarse?fullGeometry:createSet(true),limits=[capacity,capacity,capacity*2];
  for(const set of new Set([fullGeometry,lowGeometry]))set.forEach((geometry,i)=>{
    geometry.setAttribute('visionSeed',new THREE.InstancedBufferAttribute(new Float32Array(limits[i]),1).setUsage(THREE.DynamicDrawUsage));
  });
  const meshes=fullGeometry.map((geometry,i)=>{
    const mesh=new THREE.InstancedMesh(geometry,materials[i],limits[i]);
    mesh.name=['Vision / fractals rising from pavement','Vision / fractals descending from sky','Vision / surrounding folds'][i];
    mesh.count=0;mesh.frustumCulled=false;mesh.userData.collisionHeightIgnore=true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(mesh);return mesh;
  });
  const pose=new THREE.Object3D(),point=new THREE.Vector3(),counts=[0,0,0];
  let low=false,disposed=false,selectionTimer=1,selected=[],pace=1,behind=0;
  let warmup='idle',warmupMs=0,warmupPromise=null;
  // Run before the render loop. compileAsync builds the hidden zero-count pool
  // against the real scene/attachments without rendering it or advancing G.
  function prepare({renderer,scene,camera,targets=[null],prepareBeauty=null}){
    if(warmupPromise)return warmupPromise;
    warmupPromise=(async()=>{
      const start=performance.now(),visible=root.visible,target=renderer.getRenderTarget();
      const mrt=renderer.getMRT(),xrEnabled=renderer.xr.enabled;
      warmup='preparing';root.visible=true;renderer.xr.enabled=false;
      try{
        renderer.setMRT(null);
        for(const attachment of new Set(targets)){
          renderer.setRenderTarget(attachment);
          await renderer.compileAsync(root,camera,scene);
        }
        // Post's output + emissive MRT has its own fragment variant. Preparing
        // the canvas and mirrors alone leaves that work on the first G frame.
        if(prepareBeauty)await prepareBeauty(root);
        warmup='ready';
      }catch(error){warmup='failed';throw error;}
      finally{root.visible=visible;renderer.setMRT(mrt);renderer.setRenderTarget(target);renderer.xr.enabled=xrEnabled;warmupMs=performance.now()-start;}
    })();
    return warmupPromise;
  }
  function write(type,anchor,base,width,height,side=1){
    pose.position.set(anchor.x,anchor.y+base,anchor.z);
    pose.rotation.set(anchor.pitch??0,anchor.heading,0,'YXZ');
    pose.scale.set(width*side,height,profile.visionFieldHalfLength??30);pose.updateMatrix();
    const i=counts[type]++;meshes[type].setMatrixAt(i,pose.matrix);
    meshes[type].geometry.attributes.visionSeed.setX(i,anchor.index*.73+type*1.4);
  }
  function update(state={},delta=0,levels={}){
    if(disposed)return;
    const dt=clamp(delta,0,.1),values=settings.values||{};
    const enabled=values.unfoldingCity!==false&&values.dmtSpatial!==false;
    const target=enabled?clamp(journey.uniforms.amount.value*clamp(values.unfoldingIntensity??.75,0,1.5),0,1.5):0;
    amount.value+=(target-amount.value)*(1-Math.exp(-dt/.45));
    // Once the source clears (Z), retire the spatial sheets on that very
    // frame. Normal returns already fade at the shared journey clock.
    if(journey.uniforms.amount.value===0||(target===0&&amount.value<.0001))amount.value=0;
    const audible=values.reactive!==false&&(state.ignition!==false||state.parked===true)&&!state.muted&&clamp(levels.gate)>.01;
    energy.value+=((audible?clamp(levels.energy):0)-energy.value)*(1-Math.exp(-dt/.3));
    pace+=(tempoMotionGain(levels,audible)-pace)*(1-Math.exp(-dt/2));
    reach.value=low?(profile.visionArchitectureLowDistance??95):(profile.visionArchitectureDistance??190);
    selectionTimer+=dt;
    if(selectionTimer>=.2){
      selectionTimer=0;road?.frame?.updateWorldMatrix(true,false);
      selected=columns.map(anchor=>{
        point.set(anchor.x,anchor.y,anchor.z);root.localToWorld(point);
        return {anchor,depth:-point.z,distance:point.length(),side:Math.abs(point.x)};
      }).filter(p=>p.distance<reach.value&&p.depth>-48&&p.side<Math.max(26,Math.abs(p.depth)*.85))
        .sort((a,b)=>a.distance-b.distance).slice(0,low?Math.min(capacity,3):capacity);
    }
    counts.fill(0);behind=0;
    if(amount.value>.015)for(const {anchor,depth} of selected){
      if(depth<0)behind++;
      const width=Math.max(7,anchor.width*.5+2);
      const breathing=(journey.senses.breath-.5)*.12;
      const t=clamp(amount.value/.65),formation=.05+.95*t*t*(3-2*t);
      const emergence=formation*(.8+Math.sin(clock.value*.075+anchor.index*.57)*.12+breathing);
      write(0,anchor,.055,width,12*emergence);
      write(1,anchor,18,width*1.13,-15*emergence);
      if(!low)for(const side of [-1,1])write(2,anchor,.055,width,18*formation,side);
    }
    meshes.forEach((mesh,i)=>{
      mesh.count=counts[i];mesh.instanceMatrix.needsUpdate=true;mesh.geometry.attributes.visionSeed.needsUpdate=true;
    });
    root.visible=counts.some(count=>count>0);
  }
  return {root,meshes,materials,anchors,carPosition,update,prepare,setQuality(value){
    low=!!value;detail.value=!low&&!coarse?1:0;selectionTimer=1;meshes.forEach((mesh,i)=>{mesh.geometry=(low?lowGeometry:fullGeometry)[i];});
  },
    diagnostics:()=>({model:'continuous road / sky fractal field',anchors:columns.length,
      roadSheets:counts[0],skySheets:counts[1],surroundingSheets:counts[2],behindCar:behind,
      fractals:counts[0],flowers:counts[1],membranes:counts[2],vaults:0,faces:0,jewels:0,
      amount:amount.value,pace,low,distance:reach.value,capacity,layers:low?2:3,draws:counts.filter(Boolean).length,
      recursionDepth:3,geometryDetail:low||coarse?'coarse':'full',phasing:true,solidGeometry:false,
      singlePass:true,featheredBorders:true,fineDetail:detail.value>0,opacity,triangles:meshes.reduce((sum,mesh)=>sum+mesh.count*mesh.geometry.index.count/3,0),warmup,warmupMs,
      roadRooted:true,skyRooted:true,driveThroughDissolve:true,surroundsCar:true,wireframes:false,
      sharedMilkdrop:!!milkdrop,liveFeedback:!!milkdrop&&milkdrop.uniforms.gate.value>0,
      heightExcluded:true,worldAnchored:true,trackedCameraMotion:false,extraPasses:0,extraRenderTargets:0}),
    dispose(){if(disposed)return;disposed=true;root.removeFromParent();meshes.forEach(m=>m.dispose());
      for(const set of new Set([fullGeometry,lowGeometry]))set.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());},
  };
}
