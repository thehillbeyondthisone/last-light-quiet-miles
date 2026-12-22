import {createJourneyMap} from '../journeyLayout.js';
import {WHEELBASE,MAX_STEER_ANGLE,MAX_YAW_RATE} from '../state.js';
import {createInternationalBridge} from './bridge.js';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const separation=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
const mix=(a,b,t)=>a+(b-a)*t;
const position=value=>Array.isArray(value)?{x:value[0],z:value[1],y:value[2]??0}:{x:value.x,z:value.z,y:value.y??value.elevation??0};
const valid=p=>[p.x,p.y,p.z].every(Number.isFinite);

export function roadWidth(road={}){
  if(Number.isFinite(road.width))return clamp(road.width,4,32);
  return ({motorway:15,motorway_link:8,trunk:15,trunk_link:8,primary:15,secondary:14,tertiary:12,residential:8,unclassified:9,service:6,living_street:7})[road.highway]??8;
}

function clean(points,closed=false){
  const result=[];
  for(const value of points??[]){const p=position(value);if(valid(p)&&(!result.length||separation(result.at(-1),p)>.05))result.push(p);}
  if(closed&&result.length>1&&separation(result[0],result.at(-1))<.1)result.pop();
  return result;
}

function resample(points,{spacing=3,closed=false}={}){
  const source=points.map(p=>({...p}));
  if(closed)source.push({...source[0]});
  let distance=0;
  source.forEach((p,i)=>{if(i)distance+=separation(source[i-1],p);p.distance=distance;});
  if(distance<1)throw new Error('Yokohama needs a connected route at metre scale.');
  const samples=[];let cursor=0;
  for(let s=0;s<distance;s+=spacing){
    while(cursor<source.length-2&&source[cursor+1].distance<s)cursor++;
    const a=source[cursor],b=source[cursor+1],t=(s-a.distance)/Math.max(1e-6,b.distance-a.distance);
    samples.push({...a,x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:mix(a.z,b.z,t),distance:s});
  }
  samples.push({...source.at(-1),distance});
  const n=samples.length-1;
  samples.forEach((p,i)=>{
    const a=samples[i===0?(closed?n-1:0):i-1],b=samples[i===n?(closed?1:n):i+1];
    p.heading=Math.atan2(-(b.x-a.x),-(b.z-a.z));p.pitch=Math.atan2(b.y-a.y,separation(a,b));
  });
  return samples;
}

// Round only the junction corners, within the actual road width. Long surveyed
// OSM edges stay straight; this is a drive line rather than a relocated road.
function roundJunctions(points){
  const result=[],n=points.length;
  for(let i=0;i<n;i++){
    const p=points[i],before=points[(i+n-1)%n],after=points[(i+1)%n],a=separation(before,p),b=separation(p,after);
    const dx=(p.x-before.x)/Math.max(.001,a),dz=(p.z-before.z)/Math.max(.001,a),ex=(after.x-p.x)/Math.max(.001,b),ez=(after.z-p.z)/Math.max(.001,b);
    const turn=Math.acos(clamp(dx*ex+dz*ez,-1,1));
    if(turn<.24){result.push({...p});continue;}
    // A 90-degree quadratic with a 4 m trim has a sub-3 m turn radius,
    // below the stock car's 4.8 m stationary steering radius. Use the full
    // junction mouth while retaining the original drivable road union.
    const radius=Math.min(a*.65,b*.65,(p.width??14)*1.15,22);
    const t0=radius/Math.max(a,.001),t1=radius/Math.max(b,.001);
    const start={...p,x:mix(p.x,before.x,t0),z:mix(p.z,before.z,t0),y:mix(p.y,before.y,t0)};
    const end={...p,x:mix(p.x,after.x,t1),z:mix(p.z,after.z,t1),y:mix(p.y,after.y,t1)};
    for(let k=0;k<=8;k++){const t=k/8,s=1-t;result.push({...p,x:s*s*start.x+2*s*t*p.x+t*t*end.x,y:s*s*start.y+2*s*t*p.y+t*t*end.y,z:s*s*start.z+2*s*t*p.z+t*t*end.z});}
  }
  return result;
}

export function createYokohamaLayout(data){
  if(!data?.route?.points?.length)throw new Error('Yokohama road data is missing its surveyed drive route.');
  const closed=data.route.closed!==false,raw=clean(data.route.points,closed);
  if(raw.length<3)throw new Error('Yokohama route has fewer than three distinct points.');
  raw.forEach((p,i)=>{
    const segment=data.route.segments?.find(s=>i>=(s.startIndex??0)&&i<=(s.endIndex??Infinity));
    Object.assign(p,{width:roadWidth(segment??{width:14}),zone:segment?.name||data.route.name||'Yokohama waterfront',speedLimit:Math.min(55,Number(segment?.speedLimit??segment?.maxspeed)||45),covered:segment?.tunnel===true,segmentId:'waterfront'});
  });
  // At the geographic start use the first raw heading, never assume north.
  const centerlineSamples=resample(closed?roundJunctions(raw):raw,{spacing:2.5,closed});
  // A separate drive line keeps cruise in the left lane without shifting the
  // geographic road footprint or introducing camera motion.
  const laneCenters=closed?centerlineSamples.slice(0,-1):centerlineSamples;
  const leftLane=laneCenters.map((p,i)=>{
    let width=0,weight=0;
    // Lane-count tags can change at a way split. Ease that lateral change over
    // several car lengths instead of adding a metre-wide kink to the drive line.
    for(let delta=-8;delta<=8;delta++){
      const index=closed?(i+delta+laneCenters.length)%laneCenters.length:clamp(i+delta,0,laneCenters.length-1),w=Math.exp(-Math.abs(delta)/3);
      width+=laneCenters[index].width*w;weight+=w;
    }
    const lane=-Math.min(2.1,width/weight*.12);
    return {...p,x:p.x+Math.cos(p.heading)*lane,z:p.z-Math.sin(p.heading)*lane};
  });
  const samples=resample(leftLane,{spacing:2.5,closed});
  const length=samples.at(-1).distance;
  const route={id:'waterfront',samples,length,junctionDistance:0,mergeDistance:length};
  const segments=[];
  for(const road of data.roads??[]){
    if(['footway','path','cycleway','steps','pedestrian','construction','proposed'].includes(road.highway)||road.access==='no'||road.access==='private')continue;
    const points=clean(road.points);if(points.length<2)continue;
    const width=roadWidth(road),id=`road-${road.id}`;
    const roadSamples=resample(points,{spacing:6}).map(p=>({...p,width,zone:road.name||'Yokohama waterfront',speedLimit:45,covered:road.tunnel===true,segmentId:id}));
    segments.push({id,width,zone:road.name||'',samples:roadSamples,length:roadSamples.at(-1).distance});
  }
  // Use surveyed road corridors for collision, rather than inserting a rounded
  // drive-line corridor whose minimum width could mask a wider real road.
  segments.push({id:'waterfront',width:Math.min(...centerlineSamples.map(p=>p.width)),samples:centerlineSamples,length:centerlineSamples.at(-1).distance});
  const first=samples[0];
  const spawn={x:first.x,z:first.z,heading:first.heading,roadHeight:first.y};
  const layout={version:1,name:data.route.name||'Yokohama waterfront',closed,samples,centerlineSamples,length,route,segments,routes:{city:route,highway:route},parkingBays:[],spawn,bounds:data.bounds,source:data.source};
  createInternationalBridge(data)?.applyToLayout(layout);
  return layout;
}

export function createYokohamaDriveMap(layout){
  const roads=layout.segments.filter(s=>s.id!=='waterfront'),segments=roads.length?roads:layout.segments;
  const map=createJourneyMap({...layout,segments}),baseDiagnostics=map.diagnostics;
  // Collision is the union of surveyed road surfaces. Choosing only the nearest
  // centre-line incorrectly lets a narrow side road mask a broad intersection.
  const cell=24,buckets=new Map(),intervals=[];
  for(const segment of segments)for(let i=1;i<segment.samples.length;i++){
    const a=segment.samples[i-1],b=segment.samples[i],id=intervals.length,pad=segment.width/2;
    intervals.push({a,b,width:segment.width});
    for(let x=Math.floor((Math.min(a.x,b.x)-pad)/cell);x<=Math.floor((Math.max(a.x,b.x)+pad)/cell);x++)
      for(let z=Math.floor((Math.min(a.z,b.z)-pad)/cell);z<=Math.floor((Math.max(a.z,b.z)+pad)/cell);z++){
        const key=`${x},${z}`;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(id);
      }
  }
  function isDrivable(x,z,hint=map.hint){
    for(const id of buckets.get(`${Math.floor(x/cell)},${Math.floor(z/cell)}`)??[]){
      const{a,b,width}=intervals[id],dx=b.x-a.x,dz=b.z-a.z;
      const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/Math.max(.001,dx*dx+dz*dz),0,1),y=mix(a.y,b.y,t);
      if(Number.isFinite(hint?.y)&&Math.abs(y-hint.y)>2.5)continue;
      if(Math.hypot(x-mix(a.x,b.x,t),z-mix(a.z,b.z,t))<=width/2)return true;
    }
    return false;
  }
  function footprintFree(x,z,heading,{front=2.6,rear=1.9,halfWidth=.85}={}){
    const s=Math.sin(heading),c=Math.cos(heading);
    return [[-halfWidth,-front],[halfWidth,-front],[0,-front],[-halfWidth,rear],[halfWidth,rear],[0,rear],[-halfWidth,0],[halfWidth,0],[0,0]]
      .every(([lx,lz])=>isDrivable(x+lx*c+lz*s,z-lx*s+lz*c));
  }
  return Object.assign(map,{isDrivable,footprintFree,diagnostics:()=>({...baseDiagnostics(),realWorld:true,closed:layout.closed,routeMeters:layout.length,roadSegments:segments.length,collision:'union of surveyed road corridors'})});
}

export function createYokohamaGuide(layout,map,options={}){
  const angle=n=>Math.atan2(Math.sin(n),Math.cos(n)),points=layout.samples,n=points.length-1;
  let index=0,wasCruise=false,disengaged=false,active=false,status='ready',laps=0,previous=null,limit=0,checkAt=Infinity,reachedMid=false;
  function nearest(state,all=false,from=index){
    let best={index:0,distance:0,error:Infinity};
    for(let k=all?0:from-16;k<(all?n:from+80);k++){
      const i=((k%n)+n)%n,a=points[i],b=points[i+1],dx=b.x-a.x,dz=b.z-a.z;
      const t=clamp(((state.x-a.x)*dx+(state.z-a.z)*dz)/Math.max(.001,dx*dx+dz*dz),0,1);
      const error=(a.x+dx*t-state.x)**2+(a.z+dz*t-state.z)**2;
      if(error<best.error)best={index:i,distance:mix(a.distance,b.distance,t),error};
    }
    return best;
  }
  function steering(state,at,dt){
    const v=Math.max(0,state.speed)/3.6;
    // The real streets include 6.8 m carriageways. A highway's 20–30 m
    // lookahead cuts across these short junctions and overshoots the exit.
    const look=clamp(3.2+v*.65,3.8,13),target=sampleYokohamaRoute(layout,at.distance+look);
    const dx=target.x-state.x,dz=target.z-state.z,length=Math.max(.5,Math.hypot(dx,dz));
    const curvature=2*Math.sin(angle(Math.atan2(-dx,-dz)-state.heading))/length;
    const wanted=clamp(-Math.atan(curvature*WHEELBASE)*(1+v/10)/MAX_STEER_ANGLE,-1,1);
    const delta=1.5*dt/Math.max(.001,1-Math.exp(-dt*6));
    return clamp(wanted,state.steer-delta,state.steer+delta);
  }
  function surface(state){const p=map.sample(state.x,state.z,{y:state.roadHeight,segmentId:state.roadSegment});if(p)map.setHint(p);return p;}
  function clearAhead(state,at,speedLimit){
    const p={x:state.x,z:state.z,heading:state.heading,steer:state.steer,speed:state.speed};let cursor=at.index;
    for(let t=0;t<3;t+=.10){
      const near=nearest(p,false,cursor);cursor=near.index;const control=steering(p,near,.1),target=Math.min(state.targetSpeed,speedLimit);
      p.speed=p.speed>speedLimit?Math.max(target,p.speed-25*.1):p.speed+(target-p.speed)*(1-Math.exp(-.08));
      p.steer+=(control-p.steer)*(1-Math.exp(-.6));
      const v=p.speed/3.6,yaw=clamp(v/WHEELBASE*Math.tan(p.steer*MAX_STEER_ANGLE/(1+v/10)),-MAX_YAW_RATE,MAX_YAW_RATE);
      p.heading-=yaw*.1;p.x-=Math.sin(p.heading)*v*.1;p.z-=Math.cos(p.heading)*v*.1;
      if(!map.footprintFree(p.x,p.z,p.heading))return false;
    }
    return true;
  }
  function update(state,dt,input={}){
    dt=clamp(Number.isFinite(dt)?dt:1/60,.001,.05);surface(state);
    if(state.cruise&&!wasCruise){disengaged=false;index=nearest(state,true).index;checkAt=Infinity;}
    wasCruise=!!state.cruise;
    if(input.directSteer||Math.abs(input.throttle??0)>0||Math.abs(input.steer??0)>0)disengaged=true;
    active=false;
    if(disengaged){status='manual';return null;}
    if(!state.cruise||!state.ignition||state.parked||state.gear!=='D'||state.speed<0){status='idle';return null;}
    const at=nearest(state);index=at.index;
    if(at.distance>layout.length*.25&&at.distance<layout.length*.75)reachedMid=true;
    if(reachedMid&&previous!==null&&previous>layout.length-60&&at.distance<60){laps++;reachedMid=false;}
    previous=at.distance;checkAt+=dt;
    if(checkAt>=.1){
      checkAt=0;limit=45;
      for(let s=0;s<=Math.max(55,state.speed/3.6*4);s+=3){
        const p=sampleYokohamaRoute(layout,at.distance+s),a=sampleYokohamaRoute(layout,at.distance+s-3),b=sampleYokohamaRoute(layout,at.distance+s+3);
        const da=Math.atan2(-(p.x-a.x),-(p.z-a.z)),db=Math.atan2(-(b.x-p.x),-(b.z-p.z)),curvature=Math.abs(angle(db-da))/6;
        const local=Math.min(p.speedLimit,curvature>.0001?Math.sqrt(1.15/curvature)*3.6:45);
        limit=Math.min(limit,Math.sqrt((local/3.6)**2+2*1.55*s)*3.6);
      }
      status='following';
      if(!clearAhead(state,at,limit)){
        for(const candidate of [Math.min(limit,25),Math.min(limit,15),Math.min(limit,8),Math.min(limit,4),Math.min(limit,2),0]){limit=candidate;if(clearAhead(state,at,candidate))break;}
        if(!limit)status='blocked';
      }
    }
    active=true;return{steer:steering(state,at,dt),speedLimit:limit};
  }
  return{update,surface,reset(){index=0;wasCruise=false;disengaged=false;checkAt=Infinity;previous=null;reachedMid=false;},
    diagnostics:()=>({active,status,speedLimit:limit,route:'Yokohama waterfront',closed:layout.closed,geographic:true,laps,waypoints:points.length,routeMeters:layout.length,remaining:layout.length-(previous??0),continuous:true,cuts:0,cutPending:false})};
}

export function sampleYokohamaRoute(layout,distance){
  const d=layout.closed?((distance%layout.length)+layout.length)%layout.length:clamp(distance,0,layout.length),samples=layout.samples;
  let lo=0,hi=samples.length-1;
  while(lo<hi-1){const mid=(lo+hi)>>1;if(samples[mid].distance<d)lo=mid;else hi=mid;}
  const a=samples[lo],b=samples[hi],t=(d-a.distance)/Math.max(.001,b.distance-a.distance);
  return {...a,x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:mix(a.z,b.z,t),distance:d};
}
