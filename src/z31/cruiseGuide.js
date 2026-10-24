import {clamp, WHEELBASE, MAX_STEER_ANGLE, MAX_YAW_RATE} from './state.js';

// Cruise follows a route through the existing static collision map. All movement
// still goes through tick's bicycle model and its final collision check.
const SQRT2=Math.SQRT2,angle=v=>Math.atan2(Math.sin(v),Math.cos(v));

function heap() {
  const a=[];
  return {
    get length(){return a.length;},
    push(cell,cost){let i=a.length;a.push([cell,cost]);while(i){const p=(i-1)>>1;if(a[p][1]<=cost)break;a[i]=a[p];i=p;}a[i]=[cell,cost];},
    pop(){const first=a[0],last=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let c=i*2+1;if(c+1<a.length&&a[c+1][1]<a[c][1])c++;if(a[c][1]>=last[1])break;a[i]=a[c];i=c;}a[i]=last;}return first;},
  };
}

function plan(map) {
  const n=map.resolution,cell=map.cell,half=map.size/2,grid=map.grid;
  if(!grid||!n||!(cell>0))return null;
  const xOf=i=>map.center.x-half+(i+.5)*cell,zOf=j=>map.center.z-half+(j+.5)*cell;
  const i0=Math.floor((0-map.center.x+half)/cell),j0=Math.floor((0-map.center.z+half)/cell);
  if(i0<0||j0<0||i0>=n||j0>=n)return null;
  // Chamfer distance to a blocked cell. Favor the middle of clear passages so
  // the route avoids props, rather than merely tracing a line beside them.
  const clear=new Float32Array(n*n);
  for(let c=0;c<clear.length;c++)clear[c]=grid[c]===4?1e6:0;
  for(let j=1;j<n;j++)for(let i=1;i<n-1;i++){const c=j*n+i;clear[c]=Math.min(clear[c],clear[c-1]+1,clear[c-n]+1,clear[c-n-1]+SQRT2,clear[c-n+1]+SQRT2);}
  for(let j=n-2;j>=0;j--)for(let i=n-2;i>0;i--){const c=j*n+i;clear[c]=Math.min(clear[c],clear[c+1]+1,clear[c+n]+1,clear[c+n+1]+SQRT2,clear[c+n-1]+SQRT2);}
  const margin=1.35/cell,free=c=>c>=0&&c<grid.length&&grid[c]===4&&clear[c]>=margin;
  const seed=j0*n+i0;if(!free(seed))return null;
  const cost=new Float64Array(n*n).fill(Infinity),prev=new Int32Array(n*n).fill(-1),queue=heap();
  cost[seed]=0;queue.push(seed,0);
  const steps=[[-1,0,1],[1,0,1],[0,-1,1],[0,1,1],[-1,-1,SQRT2],[1,-1,SQRT2],[-1,1,SQRT2],[1,1,SQRT2]];
  while(queue.length){
    const [c,d]=queue.pop();if(d!==cost[c])continue;const i=c%n,j=(c/n)|0;
    for(const [di,dj,length] of steps){const ii=i+di,jj=j+dj;if(ii<=0||jj<=0||ii>=n-1||jj>=n-1)continue;const q=jj*n+ii;
      if(!free(q)||(di&&dj&&(!free(j*n+ii)||!free(jj*n+i))))continue;
      const clearance=clear[q]*cell,next=d+length*(1+5/(clearance*clearance));
      if(next<cost[q]){cost[q]=next;prev[q]=c;queue.push(q,next);}
    }
  }
  const rowHasRoute=j=>{for(let i=1;i<n-1;i++)if(Number.isFinite(cost[j*n+i]))return true;return false;};
  const cheapest=j=>{let c=-1,best=Infinity;for(let i=1;i<n-1;i++)if(cost[j*n+i]<best){best=cost[j*n+i];c=j*n+i;}return c;};
  // Cells from `c` back to the start.
  const trace=c=>{const out=[];for(;c>=0;c=prev[c]){out.push({x:xOf(c%n),z:zOf((c/n)|0)});if(c===seed)break;}return out;};
  let first=j0;for(let j=0;j<j0;j++)if(rowHasRoute(j)){first=j;break;}
  // Leave room to stop before the end of the finite alley.
  const end=cheapest(Math.min(j0,first+Math.ceil(4/cell)));
  if(end<0||end===seed)return null;
  const ahead=trace(end).reverse();ahead[0]={x:0,z:0};
  // The same alley behind the start, so an endless drive can use its whole length.
  let last=j0;for(let j=n-2;j>j0;j--)if(rowHasRoute(j)){last=j;break;}
  const back=last>j0?cheapest(Math.max(j0,last-Math.ceil(4/cell))):-1;
  const behind=back>=0&&back!==seed?trace(back):[{x:0,z:0}];behind[behind.length-1]={x:0,z:0};
  const route=behind.concat(ahead.slice(1));
  // Relax the grid path into a road line before following it. A short box average
  // retained every prop-sized wiggle, making cruise slalom between grid cells.
  // Every relaxation stays in the clearance field; the full vehicle forecast and
  // tick's collision gate still decide whether that line can actually be driven.
  const smooth=route.map(p=>({...p}));
  const hasClearance=(x,z)=>{const i=Math.floor((x-map.center.x+half)/cell),j=Math.floor((z-map.center.z+half)/cell);return i>0&&j>0&&i<n-1&&j<n-1&&free(j*n+i);};
  const passes=Math.ceil(50/(cell*cell));
  for(let pass=0;pass<passes;pass++){
    for(let k=1;k<smooth.length-1;k++){
      // Alternate traversal so the solve has no preferred travel direction.
      const i=pass%2?smooth.length-1-k:k,p=smooth[i],a=smooth[i-1],b=smooth[i+1];
      const x=(a.x+2*p.x+b.x)/4,z=(a.z+2*p.z+b.z)/4;
      const heading=Math.atan2(-(b.x-a.x),-(b.z-a.z));
      if(hasClearance(x,z)&&map.footprintFree(x,z,heading)){p.x=x;p.z=z;}
    }
  }
  const measure=points=>{let distance=0;return points.map((p,i)=>{if(i)distance+=Math.hypot(p.x-points[i-1].x,p.z-points[i-1].z);return {x:p.x,z:p.z,distance};});};
  // forward: back end -> start -> far end (heading roughly -Z). backward: the reverse.
  return {forward:measure(smooth),backward:measure(smooth.slice().reverse()),startIndex:behind.length-1};
}

function nearest(route,p,from=0,all=false) {
  let best={index:from,distance:route[from]?.distance||0},distance=Infinity;
  for(let i=all?0:Math.max(0,from-12);i<(all?route.length-1:Math.min(route.length-1,from+100));i++){
    const a=route[i],b=route[i+1],dx=b.x-a.x,dz=b.z-a.z,length=dx*dx+dz*dz;
    const t=length?clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/length,0,1):0;
    const ex=a.x+dx*t-p.x,ez=a.z+dz*t-p.z,d=ex*ex+ez*ez;
    if(d<distance){distance=d;best={index:i,distance:a.distance+(b.distance-a.distance)*t};}
  }
  return best;
}

function pointAt(route,distance,from=0) {
  let i=from;while(i<route.length-2&&route[i+1].distance<distance)i++;
  const a=route[i],b=route[Math.min(i+1,route.length-1)],t=clamp((distance-a.distance)/Math.max(1e-9,b.distance-a.distance),0,1);
  return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};
}

function steering(route,p,at,scale=1,dt=1/60) {
  const v=Math.max(0,p.speed)/3.6,look=clamp(3.5+v*.8,3.5,13)*scale;
  const target=pointAt(route,at.distance+look,at.index),dx=target.x-p.x,dz=target.z-p.z,length=Math.max(.5,Math.hypot(dx,dz));
  const error=angle(Math.atan2(-dx,-dz)-p.heading),curvature=2*Math.sin(error)/length;
  const desired=clamp(-Math.atan(curvature*WHEELBASE)*(1+v/10)/MAX_STEER_ANGLE,-1,1);
  // Bound the actual wheel's correction speed, accounting for tick's steering
  // damping. This also applies inside the collision forecast, so a sharper
  // emergency preview cannot assume a wheel snap the real car will never make.
  const delta=1.3*dt/Math.max(1e-9,1-Math.exp(-dt*6));
  return {steer:clamp(desired,p.steer-delta,p.steer+delta),curvature};
}

function forecast(map,route,state,index,speedLimit,scale,cutAhead=false) {
  const p={x:state.x,z:state.z,heading:state.heading,steer:state.steer,speed:state.speed},dt=.05;
  let at=nearest(route,p,index);
  for(let t=0;t<3;t+=dt){
    at=nearest(route,p,at.index);
    // Endless mode cuts to the next leg before the end wall; only the road up to it matters.
    if(cutAhead&&route.at(-1).distance-at.distance<2)return true;
    const control=steering(route,p,at,scale,dt),target=Math.min(state.targetSpeed,speedLimit);
    p.speed=p.speed>speedLimit?Math.max(target,p.speed-25*dt):p.speed+(target-p.speed)*(1-Math.exp(-dt*.8));
    p.steer+=(control.steer-p.steer)*(1-Math.exp(-dt*6));
    const v=p.speed/3.6,yaw=clamp(v/WHEELBASE*Math.tan(p.steer*MAX_STEER_ANGLE/(1+v/10)),-MAX_YAW_RATE,MAX_YAW_RATE);
    p.heading-=yaw*dt;p.x-=Math.sin(p.heading)*v*dt;p.z-=Math.cos(p.heading)*v*dt;
    if(!map.footprintFree(p.x,p.z,p.heading))return false;
  }
  return true;
}

// endless(): true while the endless-alley controller will cut to the next leg near the end,
// so the guide keeps speed up to the cut instead of braking for the end wall.
export function createCruiseGuide({map,endless=()=>false}={}) {
  const legs=map?plan(map):null;
  let leg='forward',route=legs?.forward||[];
  let index=0,wasCruise=false,disengaged=false,active=false,status=route.length?'ready':'unavailable',limit=0,scale=1,checkAt=Infinity,cutPending=false,cuts=0;
  function update(state,dt,input={}) {
    const frameDt=clamp(Number.isFinite(dt)&&dt>0?dt:1/60,.001,.05);
    const engaged=!!state.cruise;
    if(engaged&&!wasCruise){disengaged=false;checkAt=Infinity;index=nearest(route,state,0,true).index;}
    wasCruise=engaged;
    if(input.directSteer||Math.abs(input.throttle||0)>0||Math.abs(input.steer||0)>0)disengaged=true;
    active=false;cutPending=false;
    if(!route.length){status='unavailable';return null;}
    if(disengaged){status='manual';return null;}
    if(!engaged||!state.ignition||state.parked||state.gear!=='D'||state.speed<0){status='idle';return null;}
    const at=nearest(route,state,index);index=at.index;const remaining=route.at(-1).distance-at.distance;
    const loop=!!endless(),v=Math.max(0,state.speed)/3.6;
    // Ask for the cut early enough that the fade finishes before the end wall.
    if(loop&&remaining<=4+v*1.1){cutPending=true;status='leg-end';}
    if(remaining<=1.501){active=true;status='route-end';limit=0;return {steer:0,speedLimit:0};}
    checkAt+=clamp(Number.isFinite(dt)?dt:0,0,.05);
    // Manual takeover is checked above every frame. Collision forecasting is
    // budgeted to 10 Hz; inexpensive steering still follows the route each frame.
    if(checkAt<.1){active=true;return {steer:steering(route,state,at,scale,frameDt).steer,speedLimit:limit};}
    checkAt=0;
    const base=steering(route,state,at,1,frameDt),curveSpeed=Math.abs(base.curvature)>.001?Math.sqrt(1.25/Math.abs(base.curvature))*3.6:55;
    // Endless: brake only as a last resort (6 m/s²) if the cut has not happened yet.
    const stopping=Math.sqrt(Math.max(0,remaining-1.5)*2*(loop?6:2.5))*3.6;
    const requested=Math.min(42,curveSpeed,stopping);
    for(const candidate of [requested,Math.min(requested,30),Math.min(requested,22),Math.min(requested,15),Math.min(requested,9),0]){
      // Keep a successful preview length until it becomes unsafe. Switching it
      // back every 100 ms abruptly moved the steering target across the road.
      for(const candidateScale of [...new Set([scale,1,.75,1.25,.55])])if(forecast(map,route,state,index,candidate,candidateScale,loop)){
        active=true;if(!cutPending)status=candidate?'following':'blocked';limit=candidate;
        scale=candidateScale;return {steer:steering(route,state,at,scale,frameDt).steer,speedLimit:candidate};
      }
    }
    active=true;status='blocked';limit=0;return {steer:base.steer,speedLimit:0};
  }
  // Teleport to the start of the next leg: 'turn' drives the alley back the other way,
  // 'loop' restarts the same direction. Speed is kept; the caller hides the jump with a fade.
  function cut(state,mode='turn',clear=(x,z,h)=>map.footprintFree(x,z,h)) {
    if(!legs)return false;
    const nextLeg=mode==='turn'?(leg==='forward'?'backward':'forward'):leg,next=legs[nextLeg];
    for(let k=0;k<next.length-8;k++){
      if(next[k].distance<3)continue;
      const a=next[k],b=next[Math.min(next.length-1,k+8)],heading=Math.atan2(-(b.x-a.x),-(b.z-a.z));
      if(!clear(a.x,a.z,heading))continue;
      Object.assign(state,{x:a.x,z:a.z,heading,steer:0,lateralG:0,bumped:false});
      leg=nextLeg;route=next;index=k;checkAt=Infinity;scale=1;cutPending=false;cuts++;
      return true;
    }
    return false;
  }
  return {update,cut,diagnostics:()=>({active,status,speedLimit:limit,leg,cuts,cutPending,waypoints:route.length,routeMeters:route.at(-1)?.distance||0,remaining:route.length?route.at(-1).distance-route[index].distance:0})};
}
