// Metre-scale route authority shared by Blender, road drawing and collision.
// X/Z are the starting city frame; Y is road elevation. Nothing here moves the camera.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
const point=([x,z,y=0])=>({x,y,z});
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);

function spline(controls,startDirection,endDirection,spacing=3){
  const points=controls.map(point),dense=[];
  for(let i=0;i<points.length-1;i++){
    const p=points[i],q=points[i+1],before=points[Math.max(0,i-1)],after=points[Math.min(points.length-1,i+2)],length=distance(p,q);
    let m0={x:(q.x-before.x)/2,z:(q.z-before.z)/2},m1={x:(after.x-p.x)/2,z:(after.z-p.z)/2};
    if(i===0)m0={x:startDirection.x*length,z:startDirection.z*length};
    if(i===points.length-2)m1={x:endDirection.x*length,z:endDirection.z*length};
    const steps=Math.max(24,Math.ceil(length));
    for(let j=0;j<steps;j++){
      const t=j/steps,t2=t*t,t3=t2*t,a=2*t3-3*t2+1,b=t3-2*t2+t,c=-2*t3+3*t2,d=t3-t2;
      dense.push({x:a*p.x+b*m0.x+c*q.x+d*m1.x,y:mix(p.y,q.y,smooth(t)),z:a*p.z+b*m0.z+c*q.z+d*m1.z});
    }
  }
  dense.push({...points.at(-1)});
  let length=0;dense.forEach((p,i)=>{if(i)length+=distance(dense[i-1],p);p.distance=length;});
  const samples=[];let cursor=0;
  for(let s=0;s<length;s+=spacing){
    while(cursor<dense.length-2&&dense[cursor+1].distance<s)cursor++;
    const a=dense[cursor],b=dense[cursor+1],t=(s-a.distance)/Math.max(1e-9,b.distance-a.distance);
    samples.push({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:mix(a.z,b.z,t),distance:s});
  }
  samples.push({...dense.at(-1)});
  samples.forEach((p,i)=>{
    const a=samples[Math.max(0,i-1)],b=samples[Math.min(samples.length-1,i+1)];
    p.heading=Math.atan2(-(b.x-a.x),-(b.z-a.z));p.pitch=Math.atan2(b.y-a.y,distance(a,b));
  });
  return samples;
}

export function bayListeningPose(bay){
  return {x:bay.x+bay.width*.25,y:bay.y,z:bay.z-bay.length*.095,heading:-Math.PI/2};
}

export function createJourneyLayout(){
  const north={x:0,z:-1},mergeLength=Math.hypot(170,80),merge={x:170/mergeLength,z:80/mergeLength};
  const definitions=[
    {id:'approach',width:10.7,zone:'East Port',speedLimit:35,controls:[[.5,0],[.5,-100],[.5,-190],[.5,-240]],start:north,end:north},
    {id:'local',width:11,zone:'Harbor streets',speedLimit:40,controls:[[.5,-240],[-45,-370],[90,-520],[360,-540]],start:north,end:merge},
    {id:'highway',width:15,zone:'Bay Expressway',speedLimit:75,controls:[[.5,-240],[35,-340,2],[60,-480,8],[0,-720,12],[100,-1000,12],[450,-1100,12],[750,-900,10],[700,-660,8],[440,-640,6],[220,-660,3],[190,-610,1],[360,-540]],start:north,end:merge},
    {id:'return',width:12,zone:'Coast road',speedLimit:55,controls:[[360,-540],[530,-460],[650,-240],[650,100],[480,260],[160,280],[.5,140],[.5,0]],start:merge,end:north},
  ];
  const segments=definitions.map(({controls,start,end,...definition})=>{
    const samples=spline(controls,start,end),length=samples.at(-1).distance;
    samples.forEach(p=>{
      p.segmentId=definition.id;p.width=definition.width;p.zone=definition.zone;p.speedLimit=definition.speedLimit;p.covered=false;
      if(definition.id==='approach'&&p.distance>170){p.zone='Harbor junction';p.speedLimit=40;}
      if(definition.id==='highway'){
        p.covered=p.distance>=400&&p.distance<=530;
        if(p.distance<300||length-p.distance<430){p.zone='Expressway ramp';p.speedLimit=45;}
        if(p.covered){p.zone='Bay tunnel';p.speedLimit=60;}
      }
      if(definition.id==='return'){
        if(p.distance<230){p.zone='Harbor return';p.speedLimit=40;}
        else if(length-p.distance<380){p.zone='East Port';p.speedLimit=35;}
      }
    });
    return {...definition,controls:controls.map(point),samples,length};
  });
  const byId=Object.fromEntries(segments.map(segment=>[segment.id,segment]));
  function route(branch){
    const samples=[];let offset=0;
    for(const id of ['approach',branch,'return']){
      const segment=byId[id];
      segment.samples.forEach((p,i)=>{if(samples.length&&i===0)return;samples.push({...p,segmentDistance:p.distance,distance:offset+p.distance});});
      offset+=segment.length;
    }
    return {id:branch,samples,length:offset,junctionDistance:byId.approach.length,mergeDistance:byId.approach.length+byId[branch].length};
  }
  return {version:1,name:'East Port / the long way home',segments,routes:{city:route('local'),highway:route('highway')},
    junction:{x:.5,y:0,z:-240},parkingBays:[{id:'overlook',x:676,y:0,z:0,width:46,length:70,zone:'Bay overlook'}],
    bounds:{minX:-120,maxX:820,minZ:-1170,maxZ:340}};
}

// Spatial buckets hold short road intervals, not a dense kilometre-wide bitmap.
// Height continuity disambiguates the elevated deck from streets beneath it.
export function createJourneyMap(layout=createJourneyLayout()){
  const cellSize=32,buckets=new Map();
  let intervalCount=0,surfaceHint=null;
  const key=(i,j)=>`${i},${j}`;
  for(const segment of layout.segments)for(let i=0;i<segment.samples.length-1;i++){
    const a=segment.samples[i],b=segment.samples[i+1],pad=segment.width/2+4;
    const dx=b.x-a.x,dz=b.z-a.z,square=dx*dx+dz*dz;
    const interval={a,b,segment,dx,dz,denominator:Math.max(1e-9,square),
      heading:Math.atan2(-dx,-dz),pitch:Math.atan2(b.y-a.y,Math.sqrt(square))};
    intervalCount++;
    for(let x=Math.floor((Math.min(a.x,b.x)-pad)/cellSize);x<=Math.floor((Math.max(a.x,b.x)+pad)/cellSize);x++)
      for(let z=Math.floor((Math.min(a.z,b.z)-pad)/cellSize);z<=Math.floor((Math.max(a.z,b.z)+pad)/cellSize);z++){
        const id=key(x,z);if(!buckets.has(id))buckets.set(id,[]);buckets.get(id).push(interval);
      }
  }
  // The footprint and cruise forecast probe the same cell many times. Cache
  // only its candidate set; each probe still uses its own position and height.
  const nearby=new Set();
  let cellX,cellZ;
  function candidates(x,z){
    const i=Math.floor(x/cellSize),j=Math.floor(z/cellSize);
    if(i===cellX&&j===cellZ)return nearby;
    cellX=i;cellZ=j;nearby.clear();
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
      const bucket=buckets.get(key(i+dx,j+dz));
      if(bucket)for(const interval of bucket)nearby.add(interval);
    }
    return nearby;
  }
  // Private scratch for synchronous queries. Public road samples are snapshots.
  const hit={t:0,y:0,lateralDistance:0};
  function closestInterval(x,z,hint){
    const expected=hint?.y??hint?.height,hasHeight=Number.isFinite(expected);
    let best=null,bestCost=Infinity;
    for(const interval of candidates(x,z)){
      const {a,b,segment,dx,dz,denominator}=interval;
      const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/denominator,0,1);
      const y=mix(a.y,b.y,t),d=Math.hypot(x-mix(a.x,b.x,t),z-mix(a.z,b.z,t));
      // A deck is followed by height even when an unrelated street is closer in X/Z.
      const vertical=hasHeight?Math.abs(y-expected):0;
      const cost=d*d+vertical*vertical*9+(hint?.segmentId&&hint.segmentId!==segment.id&&vertical>2?36:0);
      if(cost>=bestCost)continue;
      best=interval;bestCost=cost;hit.t=t;hit.y=y;hit.lateralDistance=d;
    }
    return best;
  }
  function nearest(x,z,hint=surfaceHint){
    const interval=closestInterval(x,z,hint);
    if(!interval)return null;
    const {a,b,segment,heading,pitch}=interval,{t,y,lateralDistance}=hit;
    return {...(t<.5?a:b),x:mix(a.x,b.x,t),y,height:y,z:mix(a.z,b.z,t),width:segment.width,
      distance:mix(a.distance,b.distance,t),heading,pitch,segmentId:segment.id,lateralDistance};
  }
  function bayAt(x,z){return layout.parkingBays.find(b=>Math.abs(x-b.x)<=b.width/2&&Math.abs(z-b.z)<=b.length/2);}
  // These footprints match the authored kiosk and two benches. They remain solid
  // inside the otherwise open parking apron, including while turning into a bay.
  const bayObstacles=layout.parkingBays.flatMap(b=>[
    {x:b.x+b.width*.32,z:b.z+b.length*.32,halfX:4,halfZ:2.5},
    ...[-1,1].map(side=>({x:b.x+b.width*.35,z:b.z+side*b.length*.42,halfX:1.5,halfZ:.4})),
  ]);
  function sample(x,z,hint=surfaceHint){
    const p=nearest(x,z,hint),bay=bayAt(x,z);
    if(bay&&(!p||p.lateralDistance>p.width/2)&&(!hint||Math.abs((hint.y??hint.height??0)-bay.y)<2))return {x,y:bay.y,height:bay.y,z,heading:p?.heading||0,pitch:0,zone:bay.zone,speedLimit:15,covered:false,segmentId:bay.id,distance:0,lateralDistance:0,width:bay.width};
    return p;
  }
  function isDrivable(x,z,hint=surfaceHint){
    if(bayObstacles.some(b=>Math.abs(x-b.x)<=b.halfX&&Math.abs(z-b.z)<=b.halfZ))return false;
    const interval=closestInterval(x,z,hint);
    if(interval&&hit.lateralDistance<=interval.segment.width/2&&(!hint||!Number.isFinite(hint.y??hint.height)||Math.abs(hit.y-(hint.y??hint.height))<2.5))return true;
    const bay=bayAt(x,z);return !!bay&&(!hint||Math.abs((hint.y??hint.height??0)-bay.y)<2.5);
  }
  function footprintFree(x,z,heading,{front=2.6,rear=1.9,halfWidth=.85}={}){
    const s=Math.sin(heading),c=Math.cos(heading);
    const corners=[[-halfWidth,-front],[halfWidth,-front],[-halfWidth,rear],[halfWidth,rear]].map(([lx,lz])=>[x+lx*c+lz*s,z-lx*s+lz*c]);
    for(const b of bayObstacles){
      if(Math.abs(x-b.x)>b.halfX+4||Math.abs(z-b.z)>b.halfZ+4)continue;
      const box=[[b.x-b.halfX,b.z-b.halfZ],[b.x+b.halfX,b.z-b.halfZ],[b.x-b.halfX,b.z+b.halfZ],[b.x+b.halfX,b.z+b.halfZ]];
      const separated=[[1,0],[0,1],[c,-s],[s,c]].some(([ax,az])=>{
        const a=corners.map(([px,pz])=>px*ax+pz*az),q=box.map(([px,pz])=>px*ax+pz*az);
        return Math.max(...a)<Math.min(...q)||Math.max(...q)<Math.min(...a);
      });
      if(!separated)return false;
    }
    return [[-halfWidth,-front],[halfWidth,-front],[0,-front],[-halfWidth,rear],[halfWidth,rear],[-halfWidth,0],[halfWidth,0],[0,0]]
      .every(([lx,lz])=>isDrivable(x+lx*c+lz*s,z-lx*s+lz*c));
  }
  return {layout,sample,nearest,isDrivable,footprintFree,setHint:value=>{surfaceHint=value;},get hint(){return surfaceHint;},
    counts:()=>({segments:layout.segments.length,intervals:intervalCount,spatialBuckets:buckets.size,parkingBays:layout.parkingBays.length}),
    diagnostics:()=>({continuous:true,elevated:true,cityMeters:layout.routes.city.length,highwayMeters:layout.routes.highway.length,...{segments:layout.segments.length,spatialBuckets:buckets.size}})};
}
