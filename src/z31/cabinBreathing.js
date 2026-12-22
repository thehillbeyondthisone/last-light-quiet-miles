import * as THREE from 'three/webgpu';
import {Fn,If,uniform,float,vec2,vec3,vec4,sin,cos,mix,smoothstep,positionWorld,positionLocal,
  modelWorldMatrix,modelWorldMatrixInverse,positionView,materialColor,materialNormal,materialRoughness,materialEmissive,faceDirection} from 'three/tsl';
import {livingTissue,botanicalPressure} from '../tsl/botanicalBreathing.js';
import {createMushroomJourney,createMushroomRhythm} from './mushroomJourney.js';
import {createCabinDisplays} from './cabinDisplays.js';

// The study's morphing mineral tissue, rooted in car space so road movement
// cannot drag the pattern across the leather. No camera motion or extra RT.
export function createCabinBreathing({cockpit,profile}){
  const {clock,warp,reduced}=cockpit.displays??createCabinDisplays();
  const journey=createMushroomJourney(),color=uniform(0),detail=uniform(1);
  const {rhythm,update:updateRhythm}=createMushroomRhythm();
  const inverse=uniform(new THREE.Matrix4()),carWorld=uniform(new THREE.Matrix4());
  const point=inverse.mul(vec4(positionWorld,1)).xyz;
  const root=vec2(point.x.add(point.z.mul(.6)),point.y.add(point.z.mul(.8))).mul(5);
  const converted=new Map(),bindings=[];
  const gauge=m=>m.userData.auxGauge||/^Z31 gauge (dial|marking|needle)/i.test(m.name);
  const eligible=m=>gauge(m)||m.isMeshStandardMaterial&&!m.transparent&&m.visible!==false&&
    /padded vinyl|seat leather|console leather|gathered trim|headliner|Dash \/|soft leather|stitched leather|cluster cowl|dash moulded plastic|stack trim dark burl|door carpet|wheel leather|pad grained vinyl|column shroud|Footwell \//i.test(m.name);
  // Sample undeformed car coordinates so adjacent panels share the same wave.
  function rollSurface(material,smallDial){
    const local=material.positionNode||positionLocal;
    const p=inverse.mul(modelWorldMatrix.mul(vec4(local,1))).xyz;
    const roll=p.x.mul(6.4).add(p.z.mul(4)).sub(clock.mul(1.55));
    const curl=p.y.mul(5).sub(p.z.mul(5.5)).add(clock.mul(1.1));
    const lift=sin(roll.add(sin(curl).mul(.7)));
    // The original car has fixed circular rims. Keep its faces and needles
    // together inside them. The master car's bezels roll with the whole dash.
    const offset=smallDial
      ?vec3(cos(curl.add(p.y.mul(34))),sin(roll.add(p.x.mul(32))),0).mul(.0022)
      :vec3(cos(curl).mul(.48),lift,sin(curl.add(roll)).mul(.42)).mul(.016);
    const delta=offset.mul(warp).mul(detail);
    material.positionNode=local.add(modelWorldMatrixInverse.mul(carWorld.mul(vec4(delta,0))).xyz);
  }
  function convert(source,fixed){
    const key=source.uuid+':'+fixed;
    if(converted.has(key))return converted.get(key);
    const material=source.isNodeMaterial?source.clone():source.isMeshBasicMaterial
      ?new THREE.MeshBasicNodeMaterial().copy(source):new THREE.MeshStandardNodeMaterial().copy(source);
    converted.set(key,material);
    if(!fixed&&!reduced)rollSurface(material,source.userData.auxGauge);
    if(gauge(source))return material;
    const base=material.colorNode||materialColor.rgb,normal=material.normalNode||materialNormal;
    const roughness=material.roughnessNode||materialRoughness,emissive=material.emissiveNode||materialEmissive;
    const field=Fn(()=>{
      const result=vec4(0).toVar();
      If(warp.max(color).greaterThan(.0001),()=>{
        // Cross-currents bend the pattern even on rigid parts and low-detail geometry.
        const flow=vec2(sin(root.y.mul(2.1).add(clock.mul(1.2)).add(sin(root.x))),
          cos(root.x.mul(1.6).sub(clock.mul(1.5)).add(root.y.mul(.7))));
        result.assign(livingTissue(root.add(flow.mul(warp).mul(.32)),clock.mul(1.6)));
      });return result;
    })();
    const ridge=field.x.mul(.5).add(.5),hue=sin(field.y.mul(2.4).add(point.y).add(clock.mul(.45))).mul(.5).add(.5);
    const pigment=mix(vec3(.24,.51,.45),vec3(.53,.32,.46),hue);
    const pressure=botanicalPressure(root.mul(.6),clock);
    // Local fronts arrive at different times instead of a cabin-wide opacity wipe.
    const fade=float(1).sub(smoothstep(2.5,5,positionView.z.abs()));
    const weight=amount=>smoothstep(point.z.mul(.045).add(.02),point.z.mul(.045).add(.38),amount)
      .mul(amount.min(1)).mul(fade);
    const pigmentWeight=weight(color),reliefWeight=weight(warp);
    // Let the original grain and cabin lighting carry most of the colour, even at Max.
    const boost=color.sub(1).max(0);
    const tint=pigment.sub(.4).mul(boost.mul(.45).add(1.1)).add(1);
    material.colorNode=mix(base,base.mul(tint).mul(ridge.mul(.35).add(.81)),pigmentWeight.mul(.85));
    const veins=smoothstep(.68,.99,sin(field.y.mul(12).add(clock.mul(1.4)).add(field.x.mul(2))));
    const glow=pigment.mul(ridge.pow(3)).add(vec3(.62,.49,.33).mul(veins).mul(.18));
    material.emissiveNode=emissive.add(glow.mul(pigmentWeight).mul(boost.mul(.045).add(.065)));
    const height=field.x.mul(.008).add(pressure.mul(.003)).mul(reliefWeight).mul(warp.max(1));
    const dx=positionView.dFdx(),dy=positionView.dFdy(),n=normal.normalize();
    const r1=dy.cross(n),r2=n.cross(dx),det=dx.dot(r1).mul(faceDirection);
    const gradient=r1.mul(height.dFdx()).add(r2.mul(height.dFdy())).mul(det.sign());
    material.normalNode=mix(normal,n.mul(det.abs().max(.000001)).sub(gradient.mul(.3)).normalize(),reliefWeight.mul(detail)).normalize();
    material.roughnessNode=mix(roughness,roughness.mul(.78).max(.36),reliefWeight);
    return material;
  }
  cockpit.car.traverse(mesh=>{
    if(!mesh.isMesh||mesh.userData.action||mesh.isInstancedMesh)return;
    // Digital displays sample their live textures separately. Leave hit volumes alone.
    let fixed=false;
    for(let parent=mesh;parent&&parent!==cockpit.car;parent=parent.parent){
      if(/Glovebox|Cabin storage|accessory|stereo/i.test(parent.name))return;
      if(/steering|two-spoke|wheel|cluster.cowl/i.test(parent.name))fixed=true;
    }
    const original=mesh.material,list=Array.isArray(original)?original:[original];
    if(!list.some(eligible))return;
    const bind=m=>eligible(m)?convert(m,fixed||/wheel leather|pad grained|cluster cowl|column shroud/i.test(m.name)):m;
    mesh.material=Array.isArray(original)?list.map(bind):bind(original);
    bindings.push({mesh,original});
  });
  let low=false;
  return{
    journey,rhythm,uniforms:{clock,warp,color,detail},
    use(id){return journey.start(id);},stop:()=>journey.stop(),
    setQuality(value){low=!!value;},
    update(dt,warpStrength=1,colorStrength=1,timing=0){
      cockpit.car.updateWorldMatrix(true,false);carWorld.value.copy(cockpit.car.matrixWorld);inverse.value.copy(carWorld.value).invert();
      updateRhythm(Math.min(.1,dt)*(reduced?.2:1),journey.update(dt),timing);
      warp.value=rhythm.amount*warpStrength;color.value=rhythm.amount*colorStrength;
      clock.value=rhythm.clock;
      detail.value=low||!profile.cabinBreathingRelief?0:1;
    },
    diagnostics:()=>({...journey.snapshot(),rhythm:{...rhythm},warp:warp.value,color:color.value,meshes:bindings.length,materials:converted.size,relief:detail.value,reducedMotion:reduced}),
    dispose(){warp.value=color.value=0;for(const {mesh,original} of bindings)mesh.material=original;for(const material of converted.values())material.dispose();},
  };
}
