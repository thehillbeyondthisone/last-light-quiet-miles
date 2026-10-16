export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export function createState() {
  return { ignition:false, lights:1, wipers:0, cruise:false, speed:0, targetSpeed:55, steer:0, lane:0, travel:0, rpm:0, hazards:false, rain:true, tape:false, volume:.45, fan:0, mapLight:false, window:false, muted:false, trip:0, dimmer:1, hornAt:-10, parked:true };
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
export function tick(s, dt, input={}) {
  dt=clamp(dt,0,.05);
  if(s.ignition && input.throttle){s.parked=false;s.cruise=false;s.speed=clamp(s.speed+input.throttle*22*dt,0,95);}
  if(!s.ignition || s.parked) s.speed=Math.max(0,s.speed-35*dt);
  else if(s.cruise) s.speed+=(s.targetSpeed-s.speed)*(1-Math.exp(-dt*.8));
  else if(!input.throttle) s.speed=Math.max(0,s.speed-1.5*dt);
  const targetSteer=input.steer||0;
  s.steer+=(targetSteer-s.steer)*(1-Math.exp(-dt*6));
  s.lane=clamp(s.lane+s.steer*s.speed*.004*dt,-.8,.8);
  const moved=s.speed/3.6*dt;s.travel+=moved;s.trip+=moved;
  s.rpm=s.ignition?780+s.speed*39+Math.max(0,input.throttle||0)*350:0;
}
