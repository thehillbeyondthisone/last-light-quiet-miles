import * as THREE from 'three/webgpu';
import {attribute,float,normalViewGeometry,positionLocal,positionView,positionWorld,sin,smoothstep,uniform,vec3,mix,uv} from 'three/tsl';
import {visionAirField,visionAirBend,visionAirClearance} from '../tsl/visionAir.js';
import {visionBreath} from '../tsl/visionPattern.js';

const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,Number.isFinite(value)?value:min));

// Light lives at authored emitters, not on a camera-following fog sheet. The
// original alley has no emitter metadata; inspect its emissive bounds once.
export function collectMistSources(road){
  const sources=road.lightSources??road.neonSources;
  const found=[];
  const frame=road.frame;
  frame?.updateWorldMatrix(true,true);
  const inverse=frame?.matrixWorld.clone().invert()??new THREE.Matrix4();
  const initialFloor=road.isUpstreamCity?new THREE.Vector3(0,.03,0).applyMatrix4(inverse).y:.03;
  function add(position,color,power=1,name='City light'){
    const p=position?.isVector3?position.clone():new THREE.Vector3(...position);
    if(![p.x,p.y,p.z,power].every(Number.isFinite))return;
    const surface=road.layout?road.driveMap?.sample?.(p.x,p.z):null;
    const floor=surface?.y??initialFloor,height=p.y-floor;
    if(height<1.2||height>15||power<=0)return;
    const tint=color?.isColor?color.clone():new THREE.Color(...(Array.isArray(color)?color:[.6,.85,1]));
    const peak=Math.max(tint.r,tint.g,tint.b,.001);tint.multiplyScalar(1/peak);
    // A modest warm component keeps high roadside pools distinct from the
    // cyan/pink frontage. The actual authored source still controls the hue.
    if(height>4.7)tint.lerp(new THREE.Color(1,.55,.23),.40);
    if(found.some(s=>s.position.distanceToSquared(p)<9))return;
    found.push({position:p,floor,height,color:tint,power:clamp(power,.2,1.4),name});
  }
  if(sources){
    for(const source of sources)add(source.position,source.color,source.power??1,source.name);
  }else{
    const box=new THREE.Box3(),center=new THREE.Vector3();
    for(const root of [road.city,road.billboards])root?.traverse(mesh=>{
      if(!mesh.isMesh||mesh.isInstancedMesh||mesh.isBatchedMesh)return;
      const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
      const material=materials.find(m=>m?.emissive&&m.emissiveIntensity>0&&Math.max(m.emissive.r,m.emissive.g,m.emissive.b)>.08&&!/window|room|ground|road/i.test(m.name||''));
      if(!material)return;
      mesh.geometry.computeBoundingBox();box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
      box.getCenter(center).applyMatrix4(inverse);
      add(center,material.emissive,Math.min(1,material.emissiveIntensity*.5),material.name||mesh.name);
    });
  }
  return found;
}

// Two bounded instanced draws approximate local scattering. Smooth view-facing
// density removes hard cone/sphere silhouettes; there are no raymarch targets,
// full-screen passes or volumetric shadow maps. Both eyes see real world depth.
export function createLightMist({road,settings={values:{}},profile={},visionJourney=null}){
  const root=new THREE.Group();root.name='Atmosphere / local illuminated mist';
  root.userData.collisionHeightIgnore=true;road.frame.add(root);
  const sources=collectMistSources(road),capacity=Math.max(1,Math.floor(profile.lightMistCount??12));
  const u={clock:uniform(0),strength:uniform(0),distance:uniform(profile.lightMistDistance??150),
    visionClock:visionJourney?.uniforms.clock??uniform(0),vision:uniform(0),
    form:visionJourney?.uniforms.form??uniform(new THREE.Vector4()),
    car:uniform(new THREE.Vector3()),right:uniform(new THREE.Vector3(1,0,0))};
  const air=visionAirField(positionLocal,u.visionClock,u.vision,u.form);
  const clearance=visionAirClearance(positionWorld,u.vision);
  const bend=visionAirBend(positionLocal,u.car,u.right,u.visionClock,u.vision);
  const tint=attribute('mistTint','vec3'),phase=attribute('mistPhase','float');
  // View-space varyings follow each XR eye without asking cameraPosition's
  // lazy camera uniform to resolve while the stereo material is being built.
  const view=positionView.negate().normalize();
  const facing=normalViewGeometry.dot(view).abs().pow(1.45);
  const range=float(1).sub(smoothstep(u.distance.mul(.60),u.distance,positionWorld.xz.length()));
  // Keep the seated area and wiper/glass silhouette clear of luminous haze.
  const near=smoothstep(3,9,positionWorld.length());
  const flow=sin(positionLocal.y.mul(8).add(positionLocal.x.mul(4)).sub(u.clock.mul(.31)).add(phase)).mul(.19)
    .add(sin(positionLocal.z.mul(11).add(u.clock.mul(.18)).add(phase.mul(2))).mul(.13)).add(.67);
  const height=positionLocal.y.add(.5);
  const ends=smoothstep(.015,.18,height).mul(float(1).sub(smoothstep(.83,1,height)));
  const beamMaterial=new THREE.MeshBasicNodeMaterial({name:'Mist / bounded soft light shaft',transparent:true,depthWrite:false,
    side:THREE.BackSide,blending:THREE.AdditiveBlending,fog:false,toneMapped:false});
  beamMaterial.colorNode=tint.mul(.80);
  beamMaterial.opacityNode=facing.mul(ends).mul(flow).mul(range).mul(near).mul(u.strength).mul(.105);
  const mistMaterial=new THREE.MeshBasicNodeMaterial({name:'Mist / low drifting light pocket',transparent:true,depthWrite:false,
    side:THREE.BackSide,blending:THREE.AdditiveBlending,fog:false,toneMapped:false});
  const billow=sin(positionLocal.x.mul(7).add(positionLocal.z.mul(4)).sub(u.clock.mul(.13)).add(phase)).mul(.18)
    .add(sin(positionLocal.z.mul(13).add(u.clock.mul(.21)).add(phase)).mul(.11)).add(.64);
  const upper=float(1).sub(smoothstep(-.15,.80,positionLocal.y));
  mistMaterial.colorNode=tint.mul(.58).add(vec3(.045,.065,.08));
  mistMaterial.opacityNode=facing.pow(.7).mul(upper).mul(billow).mul(range).mul(near).mul(u.strength).mul(.115);
  for(const material of [beamMaterial,mistMaterial]){
    material.positionNode=bend;
    material.colorNode=mix(material.colorNode,air.rgb.mul(1.4).add(tint.mul(.15)),u.vision.clamp());
    material.opacityNode=material.opacityNode.mul(mix(float(1),air.a.mul(1.6),u.vision.clamp())).mul(clearance);
  }
  function pool(geometry,material,name){
    geometry.setAttribute('mistTint',new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3));
    geometry.setAttribute('mistPhase',new THREE.InstancedBufferAttribute(new Float32Array(capacity),1));
    const mesh=new THREE.InstancedMesh(geometry,material,capacity);mesh.count=0;
    mesh.name=name;mesh.frustumCulled=false;mesh.userData.collisionHeightIgnore=true;root.add(mesh);return mesh;
  }
  const shafts=pool(new THREE.ConeGeometry(1,1,20,1,true),beamMaterial,'Mist / light volumes');
  const pockets=pool(new THREE.SphereGeometry(1,12,8),mistMaterial,'Mist / roadside pockets');
  // A single sparse tube batch has actual thickness/parallax. Its open curves
  // are rooted at lamps; phases and breathing reveal pulses along their length.
  const filamentCapacity=Math.max(0,Math.floor(profile.dmtAirFilamentCount??18));
  const curve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1,0,-1),new THREE.Vector3(-.65,.55,-.4),
    new THREE.Vector3(.15,.8,.25),new THREE.Vector3(.65,.30,.7),new THREE.Vector3(1,.5,1)]);
  const filamentGeometry=new THREE.TubeGeometry(curve,32,.016,4,false);
  filamentGeometry.setAttribute('mistPhase',new THREE.InstancedBufferAttribute(new Float32Array(filamentCapacity),1));
  const filamentMaterial=new THREE.MeshBasicNodeMaterial({name:'Vision / breathing air filaments',transparent:true,
    depthWrite:false,blending:THREE.AdditiveBlending,fog:false,toneMapped:false});
  filamentMaterial.positionNode=bend;
  const along=uv().x;
  const pulse=sin(along.mul(22).sub(u.visionClock.mul(.9)).add(phase)).mul(.5).add(.5).pow(6);
  filamentMaterial.colorNode=mix(vec3(.7,.22,.035),vec3(.025,.65,.5),sin(phase).mul(.5).add(.5))
    .mul(pulse.mul(1.5).add(.45));
  filamentMaterial.opacityNode=smoothstep(0,.12,along).mul(float(1).sub(smoothstep(.8,1,along)))
    .mul(range).mul(visionAirClearance(positionWorld,float(1))).mul(u.vision.clamp()).mul(u.strength)
    .mul(visionBreath(u.visionClock).mul(.25).add(.45));
  const filaments=new THREE.InstancedMesh(filamentGeometry,filamentMaterial,filamentCapacity);
  filaments.name='Vision / sparse spatial filaments';filaments.count=0;filaments.frustumCulled=false;
  filaments.userData.collisionHeightIgnore=true;root.add(filaments);
  const pose=new THREE.Object3D(),worldPosition=new THREE.Vector3();
  const inverse=new THREE.Matrix4();
  let low=false,clock=1,elapsed=0,energy=0,activeCount=0,disposed=false;
  function update(state={},dt=0,time=null,levels={}){
    if(disposed)return;
    const delta=clamp(dt,0,.25),values=settings.values||{};
    const enabled=values.lightMist!==false&&clamp(values.lightMistIntensity??.85,0,2)>0;
    u.vision.value=enabled&&profile.dmtAir!==false&&values.dmtSpatial!==false?clamp(visionJourney?.uniforms.amount.value??0):0;
    road.frame.updateWorldMatrix(true,false);inverse.copy(road.frame.matrixWorld).invert();
    u.car.value.set(0,0,0).applyMatrix4(inverse);
    u.right.value.set(1,0,0).transformDirection(inverse);
    if(u.vision.value===0)filaments.count=0;
    const rain=state.rain===false?.28:clamp(state.weatherIntensity??.75,.12,1);
    const music=state.ignition&&!state.muted&&(state.volume??1)>0&&(state.source==='radio'||state.tape);
    const targetEnergy=music?clamp(levels.energy??levels.bass??0):0;
    energy+=(targetEnergy-energy)*(1-Math.exp(-delta/.8));
    u.strength.value=enabled?clamp(values.lightMistIntensity??.85,0,2)*(.38+rain*.62)*(1+energy*.10)*(low?.75:1):0;
    root.visible=enabled;
    elapsed=Number.isFinite(time)?time:elapsed+delta;u.clock.value=elapsed;
    clock+=delta;if(clock<1/(profile.lightMistUpdateHz??10))return;clock=0;
    const reach=low?(profile.lightMistLowDistance??80):(profile.lightMistDistance??150);
    const count=low?Math.min(capacity,profile.lightMistLowCount??5):capacity;
    u.distance.value=reach;road.frame.updateWorldMatrix(true,false);
    const candidates=[];
    for(let i=0;i<sources.length;i++){
      const source=sources[i];worldPosition.copy(source.position).applyMatrix4(road.frame.matrixWorld);
      const d=worldPosition.lengthSq();
      if(d<reach*reach&&worldPosition.z<22)candidates.push({source,index:i,d});
    }
    candidates.sort((a,b)=>a.d-b.d);activeCount=Math.min(count,candidates.length);
    for(let i=0;i<activeCount;i++){
      const {source,index}=candidates[i],p=source.position,h=source.height;
      const radius=Math.min(3.6,.65+h*.32);
      pose.position.set(p.x,source.floor+h*.5,p.z);pose.rotation.set(0,0,0);pose.scale.set(radius,h,radius);
      pose.updateMatrix();shafts.setMatrixAt(i,pose.matrix);
      // Offset puffs vary by emitter, with a gap between neighboring pools.
      pose.position.set(p.x+Math.sin(index*2.1)*.8,source.floor+.30,p.z+Math.cos(index*1.7)*1.2);
      pose.scale.set(radius*1.7,.48+Math.sin(index)*.08,radius*1.25);
      pose.updateMatrix();pockets.setMatrixAt(i,pose.matrix);
      for(const mesh of [shafts,pockets]){
        mesh.geometry.attributes.mistTint.setXYZ(i,source.color.r*source.power,source.color.g*source.power,source.color.b*source.power);
        mesh.geometry.attributes.mistPhase.setX(i,index*1.731);
      }
    }
    for(const mesh of [shafts,pockets]){
      mesh.count=activeCount;mesh.instanceMatrix.needsUpdate=true;
      mesh.geometry.attributes.mistTint.needsUpdate=true;mesh.geometry.attributes.mistPhase.needsUpdate=true;
    }
    const filamentLimit=low?Math.min(filamentCapacity,profile.dmtAirFilamentLowCount??6):filamentCapacity;
    const filamentCount=u.vision.value>0?Math.min(filamentLimit,activeCount*2):0;
    for(let i=0;i<filamentCount;i++){
      const source=candidates[Math.floor(i/2)%activeCount].source,p=source.position;
      const seed=candidates[Math.floor(i/2)%activeCount].index*1.731+i%2*2.3;
      pose.position.set(p.x,source.floor+1.7+(i%2)*2.4,p.z);
      pose.rotation.set(0,seed,Math.sin(seed)*.3);pose.scale.set(3.2,2,6);
      pose.updateMatrix();filaments.setMatrixAt(i,pose.matrix);filamentGeometry.attributes.mistPhase.setX(i,seed);
    }
    filaments.count=filamentCount;filaments.instanceMatrix.needsUpdate=true;filamentGeometry.attributes.mistPhase.needsUpdate=true;
  }
  function dispose(){
    if(disposed)return;disposed=true;root.removeFromParent();
    for(const mesh of [shafts,pockets,filaments]){mesh.geometry.dispose();mesh.material.dispose();mesh.dispose();}
  }
  return {root,shafts,pockets,filaments,uniforms:u,sources,visionJourney,update,setQuality(value){low=!!value;clock=1;},dispose,
    diagnostics:()=>({active:root.visible&&u.strength.value>0,sources:sources.length,visible:activeCount,capacity,distance:u.distance.value,
      strength:u.strength.value,draws:2+(filaments.count>0?1:0),dmtAmount:u.vision.value,filaments:filaments.count,
      sharedDmtClock:!!visionJourney,extraPasses:0,extraRenderTargets:0,worldAnchored:true,heightExcluded:true,volumetricShadows:false,low})};
}
