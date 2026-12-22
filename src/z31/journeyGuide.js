import {clamp,WHEELBASE,MAX_STEER_ANGLE,MAX_YAW_RATE} from './state.js';
import {bayListeningPose} from './journeyLayout.js';

const angle=v=>Math.atan2(Math.sin(v),Math.cos(v));
const wrap=(v,length)=>((v%length)+length)%length;

function nearest(route,p,from=0,all=false){
  const points=route.samples,n=points.length-1;let result={index:0,distance:0,error:Infinity};
  const first=all?0:from-20,last=all?n:from+100;
  for(let k=first;k<last;k++){
    const i=wrap(k,n),a=points[i],b=points[i+1],dx=b.x-a.x,dz=b.z-a.z,length=dx*dx+dz*dz;
    const t=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/Math.max(1e-9,length),0,1),error=(a.x+dx*t-p.x)**2+(a.z+dz*t-p.z)**2;
    if(error<result.error)result={index:i,distance:a.distance+(b.distance-a.distance)*t,error};
  }
  return result;
}

function pointAt(route,distance){
  const s=wrap(distance,route.length),points=route.samples;let lo=0,hi=points.length-1;
  while(lo<hi-1){const mid=(lo+hi)>>1;if(points[mid].distance<s)lo=mid;else hi=mid;}
  const a=points[lo],b=points[hi],t=(s-a.distance)/Math.max(1e-9,b.distance-a.distance);
  return {...a,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};
}

function steering(route,state,at,dt){
  const v=Math.max(0,state.speed)/3.6,look=clamp(5+v*1.25,5,40),target=pointAt(route,at.distance+look);
  const dx=target.x-state.x,dz=target.z-state.z,length=Math.max(.5,Math.hypot(dx,dz));
  const error=angle(Math.atan2(-dx,-dz)-state.heading),curvature=2*Math.sin(error)/length;
  const desired=clamp(-Math.atan(curvature*WHEELBASE)*(1+v/10)/MAX_STEER_ANGLE,-1,1);
  const delta=1.1*dt/Math.max(1e-9,1-Math.exp(-dt*6));
  return {steer:clamp(desired,state.steer-delta,state.steer+delta),curvature};
}

// Bay 03 sits back from the rail. There is room for a low-speed forward
// turn, a straight crossing of the apron, then a left onto the coast road.
// These points are steering targets only. The drivetrain moves every metre.
function createBayDeparture(layout){
  const bay=layout?.parkingBays?.find(b=>b.id==='overlook');
  const home=layout?.segments?.find(segment=>segment.id==='return');
  if(!bay||!home)return null;
  const start=bayListeningPose(bay),samples=[];
  const r=7.35,bend=8.5,farZ=start.z+2*r;
  const merge=nearest(home,{x:bay.x-10,z:farZ+bend},0,true).distance;
  const lane=pointAt(home,merge);
  let length=0;
  function add(x,z){
    const p=samples.at(-1);
    if(p)length+=Math.hypot(x-p.x,z-p.z);
    samples.push({x,z,distance:length,y:bay.y,segmentId:bay.id});
  }
  for(let i=0;i<=32;i++){
    const a=i*Math.PI/32;
    add(start.x+r*Math.sin(a),start.z+r*(1-Math.cos(a)));
  }
  for(let i=0;i<=16;i++){
    const a=i*Math.PI/32;
    add(lane.x+bend*(1-Math.sin(a)),lane.z-bend*Math.cos(a));
  }
  const end=length;
  // Run the clearance preview well past the handoff.
  for(let d=2;d<=60;d+=2){
    const p=pointAt(home,merge+d);add(p.x,p.z);
  }
  return {samples,length,end,near:s=>Math.hypot(s.x-start.x,s.z-start.z)<1.25&&
    Math.abs(angle(s.heading-start.heading))<.14&&Math.abs(s.speed)<.5};
}

export function createJourneyGuide({map,getPreference=()=> 'highway',getPace=()=>1}={}){
  const routes=map?.layout.routes;let selected='highway',route=routes?.highway,index=0,preference=null;
  let wasCruise=false,disengaged=false,active=false,status=route?'ready':'unavailable',limit=0,checkAt=Infinity,laps=0,previousDistance=null,lastBranch=null,visitedBranch=false;
  let pace=1,lateralAcceleration=1.3;
  const bay=createBayDeparture(map?.layout);
  let departing=false;
  const wanted=()=>{const value=preference??getPreference();return ['city','highway','mixed'].includes(value)?value:'highway';};
  const branchForNext=()=>wanted()==='mixed'?(lastBranch==='highway'?'city':'highway'):wanted();
  function surface(state){
    if(!map)return null;
    const hint=Number.isFinite(state.roadHeight)?{y:state.roadHeight,segmentId:state.roadSegment}:map.hint;
    const result=map.sample(state.x,state.z,hint);if(result)map.setHint(result);return result;
  }
  function choose(at,state,force=false){
    if(!route)return at;
    // Both routes share this stretch. Changes on a branch wait until the next fork.
    if(force||at.distance<route.junctionDistance-18){
      const branch=branchForNext();
      if(branch!==selected){selected=branch;route=routes[selected];at=nearest(route,state,0,true);index=at.index;checkAt=Infinity;}
    }
    return at;
  }
  function clearAhead(state,at,speedLimit,path=route){
    const p={x:state.x,z:state.z,heading:state.heading,steer:state.steer,speed:state.speed},dt=.1;let cursor=at.index;
    for(let t=0;t<2.5;t+=dt){
      const near=nearest(path,p,cursor);cursor=near.index;const control=steering(path,p,near,dt);
      const target=Math.min(state.targetSpeed,speedLimit);
      p.speed=p.speed>speedLimit?Math.max(target,p.speed-25*dt):p.speed+(target-p.speed)*(1-Math.exp(-dt*.8));
      p.steer+=(control.steer-p.steer)*(1-Math.exp(-dt*6));
      const v=p.speed/3.6,yaw=clamp(v/WHEELBASE*Math.tan(p.steer*MAX_STEER_ANGLE/(1+v/10)),-MAX_YAW_RATE,MAX_YAW_RATE);
      p.heading-=yaw*dt;p.x-=Math.sin(p.heading)*v*dt;p.z-=Math.cos(p.heading)*v*dt;
      // Forecast deck heights from the selected route, rather than using the
      // current height for the entire horizon on a rising ramp.
      const roadPoint=pointAt(path,near.distance),saved=map.hint;map.setHint(roadPoint);
      const free=map.footprintFree(p.x,p.z,p.heading);map.setHint(saved);if(!free)return false;
    }
    return true;
  }
  function update(state,dt,input={}){
    const frameDt=clamp(Number.isFinite(dt)&&dt>0?dt:1/60,.001,.05),engaged=!!state.cruise;
    surface(state);
    if(!engaged)departing=false;
    if(engaged&&!wasCruise){
      disengaged=false;checkAt=Infinity;
      departing=!!bay?.near(state);
      // Re-engaging on either physical branch follows that branch to its merge.
      const city=routes&&nearest(routes.city,state,0,true),highway=routes&&nearest(routes.highway,state,0,true);
      if(city&&highway){
        selected=city.error+1<highway.error?'city':highway.error+1<city.error?'highway':branchForNext();
        route=routes[selected];index=nearest(route,state,0,true).index;
      }
    }
    wasCruise=engaged;
    if(input.directSteer||Math.abs(input.throttle||0)>0||Math.abs(input.steer||0)>0)disengaged=true;
    active=false;
    if(!route){status='unavailable';return null;}
    if(disengaged){
      // Don't unleash the highway set speed if a hand takes the wheel
      // while the nose is still facing the rail.
      if(departing){state.cruise=false;departing=false;wasCruise=false;}
      status='manual';return null;
    }
    if(!engaged||!state.ignition||state.parked||state.gear!=='D'||state.speed<0){status='idle';return null;}
    if(departing){
      const at=nearest(bay,state,0,true);
      if(at.distance<bay.end){
        checkAt+=frameDt;
        if(checkAt>=.1){
          checkAt=0;limit=clearAhead(state,at,10,bay)?10:0;
        }
        active=true;status=limit?'leaving-bay':'blocked';
        return {steer:steering(bay,state,at,frameDt).steer,speedLimit:limit};
      }
      departing=false;checkAt=Infinity;
      index=nearest(route,state,0,true).index;
    }
    let at=nearest(route,state,index);at=choose(at,state);index=at.index;
    // Someone starting at Bay Rest still has to drive a branch to earn a lap.
    if(at.distance>route.junctionDistance+50&&at.distance<route.mergeDistance-12)visitedBranch=true;
    if(visitedBranch&&previousDistance!==null&&previousDistance>route.length-60&&at.distance<60){laps++;lastBranch=selected;visitedBranch=false;}
    previousDistance=at.distance;
    const base=steering(route,state,at,frameDt);checkAt+=frameDt;
    if(checkAt>=.1){
      const requestedPace=getPace();pace=Number.isFinite(requestedPace)?clamp(requestedPace,1,1.25):1;
      lateralAcceleration=clamp(1.3+(pace-1)*4.5,1.3,2.4);
      checkAt=0;let requested=Math.min(95,75*pace);
      // Braking preview anticipates lower ramp/urban limits as well as curves.
      for(let s=0;s<=Math.max(50,state.speed/3.6*3);s+=6){
        const p=pointAt(route,at.distance+s),a=pointAt(route,at.distance+s-7),b=pointAt(route,at.distance+s+7);
        const headingA=Math.atan2(-(p.x-a.x),-(p.z-a.z)),headingB=Math.atan2(-(b.x-p.x),-(b.z-p.z));
        const curvature=Math.abs(angle(headingB-headingA))/14,curve=curvature>.0001?Math.sqrt(lateralAcceleration/curvature)*3.6:95;
        const local=Math.min(p.speedLimit*pace,curve),braking=Math.sqrt((local/3.6)**2+2*2*s)*3.6;
        requested=Math.min(requested,braking);
      }
      limit=requested;status='following';
      if(!clearAhead(state,at,limit)){
        for(const candidate of [Math.min(limit,35),Math.min(limit,20),Math.min(limit,10),0]){
          limit=candidate;if(clearAhead(state,at,candidate))break;
        }
        if(!limit)status='blocked';
      }
    }
    active=true;return {steer:base.steer,speedLimit:limit};
  }
  return {update,surface,canLeaveBay:state=>!!bay?.near(state),setPreference:value=>{if(['city','highway','mixed'].includes(value))preference=value;},
    diagnostics:()=>({active,status,speedLimit:limit,pace,lateralAcceleration,route:selected,preference:wanted(),laps,continuous:true,cutPending:false,cuts:0,waypoints:route?.samples.length||0,routeMeters:route?.length||0,remaining:route?route.length-(previousDistance||0):0})};
}
