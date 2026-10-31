import * as THREE from 'three/webgpu';
import {uniform,positionWorld,vec3,vec4,float,smoothstep,mix} from 'three/tsl';

// One physical wavefront for pavement, facades and sky. The inverse moving-world
// matrix includes deck elevation and pitch; neither eye nor camera is displaced.
export function createEchoPulse({road,timeline}){
  const uniforms={route:uniform(new THREE.Matrix4()),clock:uniform(0),speed:uniform(72),
    reach:uniform(900),duration:uniform(1),gain:uniform(0),delay:uniform(0)};
  const packets=timeline.events.map(()=>uniform(new THREE.Vector4(0,0,-100,0)));
  const heights=timeline.events.map(()=>uniform(0));
  const routePosition=uniforms.route.mul(vec4(positionWorld,1)).xyz;
  function sample(position=routePosition,{delay=uniforms.delay}={}){
    let light=vec3(0);
    packets.forEach((packet,i)=>{
      const delta=vec3(position.x.sub(packet.x),position.y.sub(heights[i]),position.z.sub(packet.y));
      const distance=delta.length();
      const phase=uniforms.clock.sub(packet.z).sub(delay).sub(distance.div(uniforms.speed)).div(uniforms.duration);
      const front=smoothstep(0,.12,phase).mul(float(1).sub(smoothstep(.25,1.35,phase)));
      const reach=float(1).sub(smoothstep(uniforms.reach.mul(.75),uniforms.reach,distance));
      const palette=mix(vec3(.04,.95,.85),vec3(.65,.12,1.1),smoothstep(.15,1.2,phase));
      light=light.add(palette.mul(front).mul(reach).mul(packet.w));
    });
    return light.mul(uniforms.gain);
  }
  function update(config,enabled,state={}){
    if(road.isUpstreamCity){
      // That scene's frame also contains the imported city's fixed anchor/yaw.
      // Route poses describe the car before that asset transform, not GLB space.
      uniforms.route.value.makeRotationY(state.heading??0);
      uniforms.route.value.setPosition(state.x??0,state.roadHeight??0,state.z??0);
    }else if(road.frame){road.frame.updateWorldMatrix(true,false);uniforms.route.value.copy(road.frame.matrixWorld).invert();}
    uniforms.clock.value=timeline.time;uniforms.speed.value=config.speed;
    uniforms.reach.value=config.radius;uniforms.duration.value=config.duration;uniforms.gain.value=enabled?1:0;
    timeline.events.forEach((event,i)=>{
      packets[i].value.set(event.x,event.z,event.born,event.strength);heights[i].value=event.y??.7;
    });
  }
  return {uniforms,packets,routePosition,sample,update};
}

// CPU equivalent used for spatial timing checks and diagnostics.
export function echoArrival(event,point,speed=72){
  return Math.hypot(point.x-event.x,(point.y??0)-(event.y??.7),point.z-event.z)/speed;
}
