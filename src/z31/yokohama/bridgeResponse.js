import {WHEELBASE,clamp} from '../state.js';

// masterCockpit places the driver's eye at local z .36, 1.60 m behind
// the front axle. Use the same origin as the projected road-frame pose.
const FRONT=1.60-.36;
const REAR=FRONT-WHEELBASE;

// Put the seams at the ends of each named crossing on the route, including
// the opposite carriageway. Internal vertices are bends, not more joints.
function bridgeJoints(data,bridge){
  const names=new Set((data.route?.segments??[]).filter(s=>s.bridge&&s.name).map(s=>s.name));
  const joints=[];
  for(const {id,name,points,width,bridge:isBridge} of data.roads??[]){
    if(!isBridge||!names.has(name)||points.length<2)continue;
    for(const i of [0,points.length-1]){
      const [x,z]=points[i],a=points[Math.max(0,i-1)],b=points[Math.min(i+1,points.length-1)];
      const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(!length)continue;
      const dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length;
      joints.push({wayId:id,x,z,y:bridge?.elevation(x,z)??0,width,dx,dz,heading:Math.atan2(-dx,-dz)});
    }
  }
  return joints;
}

// The mapped streets use local road names, even at the water. Measure the
// nearest shoreline occasionally and let the exterior audio bus ease the gain.
function shoreline(data){
  const edges=[];
  for(const area of [...(data.coastline??[]),...(data.water??[])]){
    const points=area.points??area;
    for(let i=1;i<points.length;i++){
      const [x,z]=points[i-1],dx=points[i][0]-x,dz=points[i][1]-z;
      const lengthSq=dx*dx+dz*dz;
      if(lengthSq)edges.push({x,z,dx,dz,lengthSq});
    }
  }
  return (x,z)=>{
    let nearest=150*150;
    for(const edge of edges){
      const u=x-edge.x,v=z-edge.z;
      const t=clamp((u*edge.dx+v*edge.dz)/edge.lengthSq,0,1);
      nearest=Math.min(nearest,(u-t*edge.dx)**2+(v-t*edge.dz)**2);
    }
    const mix=clamp((150-Math.sqrt(nearest))/105,0,1);
    return mix*mix*(3-2*mix);
  };
}

export function createBridgeResponse(data,bridge){
  const joints=bridgeJoints(data,bridge),exposure=shoreline(data);
  let lastX,lastZ,lastDX,lastDZ,harborExposure=0,clock=0;
  let frontHits=0,rearHits=0,pulse=0,pitch=0;
  const hits=[];

  function update(state,dt=0){
    const {x,z,heading,speed}=state,dx=-Math.sin(heading),dz=-Math.cos(heading);
    const distance=lastX===undefined?Infinity:Math.hypot(x-lastX,z-lastZ),velocity=Math.abs(speed)/3.6;
    const continuous=dt>0&&dt<=.25&&distance<=velocity*dt+.35;
    clock-=dt;
    if(!continuous||clock<=0){harborExposure=exposure(x,z);clock=.2;}
    state.harborExposure=harborExposure;
    hits.length=0;
    const decay=continuous?Math.exp(-dt/.05):0;
    pulse*=decay;pitch*=decay;

    // Sweep both axle centres across finite-width seams. This naturally
    // handles reversing or stopping between the two contacts.
    if(continuous&&velocity>.1&&distance>0){
      for(const joint of joints){
        if(Math.abs(x-joint.x)>15||Math.abs(z-joint.z)>15)continue;
        for(const offset of [FRONT,REAR]){
          const ax=lastX+offset*lastDX-joint.x,az=lastZ+offset*lastDZ-joint.z;
          const bx=x+offset*dx-joint.x,bz=z+offset*dz-joint.z;
          const a=ax*joint.dx+az*joint.dz,b=bx*joint.dx+bz*joint.dz;
          if((a<0)===(b<0))continue;
          const t=a/(a-b),across=(ax+(bx-ax)*t)*joint.dz-(az+(bz-az)*t)*joint.dx;
          if(Math.abs(across)>joint.width/2)continue;
          const front=offset===FRONT;
          if(front)frontHits++;else rearHits++;
          hits.push({id:frontHits+rearHits,axle:front?'front':'rear',delay:t*dt,
            strength:clamp(Math.sqrt(velocity/18),.12,1)});
        }
      }
      // At low frame rates both axles can arrive in one update. Keep their
      // subframe spacing for the audio clock and the last impulse for pitch.
      if(hits.length>1)hits.sort((a,b)=>a.delay-b.delay);
      if(hits.length){
        const last=hits.at(-1);
        pulse=last.strength;pitch=last.axle==='front'?pulse:-pulse;
      }
    }
    state.jointHits=hits;state.jointPulse=pulse;state.jointPitch=pitch;
    lastX=x;lastZ=z;lastDX=dx;lastDZ=dz;
  }
  return {joints,update,diagnostics:()=>({joints:joints.length,frontHits,rearHits,harborExposure})};
}
