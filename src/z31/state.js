export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
// Route pose (x, z, heading) is in the city's starting frame; heading 0 faces -Z, positive turns left.
export const WHEELBASE = 2.32, MAX_STEER_ANGLE = .45, MAX_YAW_RATE = .6, MAX_REVERSE = 12;
export function createState() {
  return { ignition:false, lights:1, wipers:0, cruise:false, speed:0, targetSpeed:55, steer:0, lane:0, travel:0, rpm:0, hazards:false, rain:true, tape:false, volume:.45, fan:0, mapLight:false, window:false, muted:false, trip:0, dimmer:1, hornAt:-10, parked:true, x:0, z:0, heading:0, bumped:false };
}
export function action(s, id) {
  switch(id) {
    case 'ignition': s.ignition=!s.ignition; if(!s.ignition){s.cruise=false;s.parked=true;} break;
    case 'lights': s.lights=(s.lights+1)%3; break;
    case 'wipers': s.wipers=(s.wipers+1)%3; break;
    case 'cruise': if(s.ignition){s.cruise=!s.cruise;s.parked=!s.cruise;} break;
    case 'park': s.cruise=false;s.parked=true;s.speed=0;break;
    case 'hazards':case 'rain':case 'tape':case 'mapLight':case 'window':case 'muted': s[id]=!s[id];break;
    case 'volDown':s.volume=clamp(s.volume-.1,0,1);break;
    case 'volUp':s.volume=clamp(s.volume+.1,0,1);break;
    case 'fan':s.fan=(s.fan+1)%4;break;
    case 'trip':s.trip=0;break;
    case 'dimmer':s.dimmer=s.dimmer>.65?.4:1;break;
  }
}
const decay=(v,amount)=>Math.sign(v)*Math.max(0,Math.abs(v)-amount);
// world (optional): {footprintFree(x,z,heading)} — the drivable-area map.
export function tick(s, dt, input={}, world=null) {
  dt=clamp(dt,0,.05);
  const throttle=input.throttle||0;
  if(s.ignition && throttle){
    s.parked=false;s.cruise=false;
    // Braking from forward motion, then reverse once stopped.
    if(throttle<0&&s.speed>0)s.speed=Math.max(0,s.speed+throttle*35*dt);
    else s.speed=clamp(s.speed+throttle*22*dt,-MAX_REVERSE,95);
  }
  if(!s.ignition || s.parked) s.speed=decay(s.speed,35*dt);
  else if(s.cruise) s.speed+=(s.targetSpeed-s.speed)*(1-Math.exp(-dt*.8));
  else if(!throttle) s.speed=decay(s.speed,1.5*dt);
  const targetSteer=input.steer||0;
  s.steer+=(targetSteer-s.steer)*(1-Math.exp(-dt*6));
  s.lane=clamp(s.lane+s.steer*s.speed*.004*dt,-.8,.8);
  // Kinematic bicycle model, speed-sensitive steering, yaw rate capped for seated VR comfort.
  const v=s.speed/3.6,angle=s.steer*MAX_STEER_ANGLE/(1+Math.abs(v)/10);
  const yawRate=clamp(v/WHEELBASE*Math.tan(angle),-MAX_YAW_RATE,MAX_YAW_RATE);
  const heading=s.heading-yawRate*dt,x=s.x-Math.sin(heading)*v*dt,z=s.z-Math.cos(heading)*v*dt;
  let moved=Math.abs(v*dt);
  if(!world||world.footprintFree(x,z,heading)){s.x=x;s.z=z;s.heading=heading;s.bumped=false;}
  else{
    // Contact: keep only the velocity component along the wall (slide on one axis); head-on stops.
    if(!s.bumped)s.contacts=(s.contacts||0)+1;s.bumped=true;s.cruise=false;
    const dx=Math.abs(x-s.x),dz=Math.abs(z-s.z),full=Math.max(1e-9,moved);
    if(dx>1e-5&&dx>=dz*.25&&world.footprintFree(x,s.z,s.heading)){s.x=x;moved=dx;s.speed*=dx/full;}
    else if(dz>1e-5&&dz>=dx*.25&&world.footprintFree(s.x,z,s.heading)){s.z=z;moved=dz;s.speed*=dz/full;}
    else{s.speed=0;moved=0;}
  }
  s.travel+=moved;s.trip+=moved;
  s.rpm=s.ignition?780+Math.abs(s.speed)*39+Math.max(0,throttle)*350:0;
}
