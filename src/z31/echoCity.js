import * as THREE from 'three/webgpu';
import {Fn,uniform,positionWorld,normalWorld,materialEmissive,vec2,vec3,float,sin,cos,smoothstep,mix} from 'three/tsl';
import {createEchoTimeline,ECHO_LEAD,ECHO_SPEED} from './echoTimeline.js';
import {performanceProfile} from '../platform/performanceProfile.js';

/** Temporal facade light, rendered through the existing per-eye wet-ground pass.
 * No new geometry, targets, lights, collision surfaces or camera offsets.
 */
export function createEchoCity({road}) {
  const timeline=createEchoTimeline({projectPose:cuePose}),pose=uniform(new THREE.Vector3()),clock=uniform(0),delay=uniform(ECHO_LEAD),gain=uniform(0);
  const packets=timeline.events.map(()=>uniform(new THREE.Vector4(0,0,-100,0)));
  const turns=timeline.events.map(()=>uniform(new THREE.Vector2()));
  const replacements=new Map(),bindings=[];
  let low=false,reflectionDepth=0,reflectionSamples=0;
  const ripple=Fn(()=>{
    const c=cos(pose.z),s=sin(pose.z);
    // Inverse of upstreamCity's moving city frame. Echoes stay at their recorded
    // route positions as the car translates and turns beneath the seated viewer.
    const route=vec2(c.mul(positionWorld.x).add(s.mul(positionWorld.z)).add(pose.x),
      c.mul(positionWorld.z).sub(s.mul(positionWorld.x)).add(pose.y));
    const sum=vec3(0).toVar();
    for(let i=0;i<packets.length;i++) {
      const event=packets[i],turn=turns[i],delta=route.sub(event.xy),distance=delta.length();
      const across=delta.x.mul(cos(turn.x)).sub(delta.y.mul(sin(turn.x)));
      const bend=sin(across.mul(.42)).mul(turn.y).mul(.16);
      const arrival=distance.sub(3).max(0).div(ECHO_SPEED).add(positionWorld.y.max(0).mul(.025));
      const phase=clock.sub(event.z).sub(delay).sub(arrival).add(bend);
      // Rounded, broad envelopes avoid a strobe and tolerate frame-skipped mirrors.
      const envelope=smoothstep(0,.38,phase).mul(float(1).sub(smoothstep(.85,1.8,phase)));
      const local=float(1).sub(smoothstep(performanceProfile.echoCityRadius*.63,performanceProfile.echoCityRadius,distance));
      const thread=sin(positionWorld.y.mul(2.4).add(across.mul(.22)).sub(phase.mul(2))).mul(.5).add(.5).pow(8);
      const color=mix(vec3(.025,.80,.68),vec3(.45,.10,.85),smoothstep(.25,1.5,phase));
      sum.addAssign(color.mul(envelope).mul(local).mul(event.w).mul(thread.mul(.7).add(.3)));
    }
    // Facade surfaces only; shared concrete materials also cover horizontal ledges.
    const facade=float(1).sub(smoothstep(.35,.7,normalWorld.y.abs()));
    const height=smoothstep(.5,2,positionWorld.y).mul(float(1).sub(smoothstep(22,30,positionWorld.y)));
    return sum.mul(facade).mul(height).mul(gain).min(vec3(2.2));
  })();
  road.city?.traverse(mesh=>{
    if(!mesh.isMesh) return;
    const original=mesh.material;
    const replace=source=>{
      if(!source?.isMeshStandardMaterial || source.transparent || !/^(window|room|Concrete|Black Painted Plaster)$/i.test(source.name)) return source;
      if(replacements.has(source)) return replacements.get(source);
      const material=new THREE.MeshStandardNodeMaterial().copy(source);
      material.name=`${source.name} · Echo City`;
      material.emissiveNode=materialEmissive.add(ripple.mul(/window|room/i.test(source.name)?2.3:1.6));
      replacements.set(source,material);return material;
    };
    mesh.material=Array.isArray(original)?original.map(replace):replace(original);
    if(mesh.material!==original) bindings.push({mesh,original});
  });
  function cuePose(state) {
    const heading=state.heading||0;
    return {...state,x:(state.x||0)-Math.sin(heading)*14,z:(state.z||0)-Math.cos(heading)*14};
  }
  function update(state,dt,music={},paused=false) {
    timeline.update(dt,state,music,paused);
    pose.value.set(state.x||0,state.z||0,state.heading||0);clock.value=timeline.time;
    gain.value=timeline.enabled?(low?.45:1.6):0;
    timeline.events.forEach((event,i)=>{
      packets[i].value.set(event.x,event.z,event.born,event.strength);
      turns[i].value.set(event.heading,event.bend);
    });
  }
  function beginReflection() { reflectionDepth++;delay.value=0;reflectionSamples++; }
  function endReflection() { reflectionDepth=Math.max(0,reflectionDepth-1);if(!reflectionDepth)delay.value=ECHO_LEAD; }
  function trigger(state={},strength=1) {
    // Place the cue beyond the bonnet so the reflection and its source are both
    // visible from a seated eye position; remember its route location and bend.
    return timeline.trigger(state,strength);
  }
  return {timeline,update,beginReflection,endReflection,setEnabled:timeline.setEnabled,trigger,
    setQuality:value=>{low=!!value;},
    diagnostics:()=>({...timeline.diagnostics(),materialCount:replacements.size,extraDrawCalls:0,extraRenderTargets:0,
      reflectionSamples,reading:reflectionDepth?'reflection':'facade',low,stereo:'existing per-eye planar targets'}),
    dispose(){for(const {mesh,original} of bindings)mesh.material=original;for(const material of replacements.values())material.dispose();replacements.clear();}
  };
}
