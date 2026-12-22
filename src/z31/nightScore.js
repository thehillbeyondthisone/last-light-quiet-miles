// A musical phrase, a stretch of road and a vision have independent clocks.
// Only the driver, the cruise guide and the tape transport own their positions.
const clamp=(n,max=1)=>Number.isFinite(n)?Math.max(0,Math.min(n,max)):0;
const ease=(from,to,dt,seconds)=>from+(to-from)*(1-Math.exp(-dt/seconds));
const ramp=(from,to,n)=>{
  const t=clamp((n-from)/(to-from));
  return t*t*(3-2*t);
};

export function createNightScore({reduced=false}={}){
  const mix={clock:0,lsd:0,cannabis:0,mushrooms:0,dmt:0,phrase:0,pulse:0,
    tunnel:0,exit:0,bay:0,runout:0,afterglow:0};
  const sessions={cannabis:0,lsd:0};
  let depth=.8,wasCovered=false,exitTime=30,fast=0,slow=0;
  const duration={cannabis:180,lsd:300};
  function toggle(id){
    if(!Object.hasOwn(sessions,id))return false;
    sessions[id]=sessions[id]?0:duration[id];
    return !!sessions[id];
  }
  function clear(){
    sessions.lsd=sessions.cannabis=0;
    mix.lsd=mix.cannabis=mix.dmt=mix.mushrooms=mix.afterglow=0;
  }
  function update(dt,state,levels={},mushrooms=0,dmt=0){
    dt=clamp(dt,.25);
    if(!dt)return mix;
    const movement=reduced?.23:1;
    mix.clock+=dt*movement;
    // Two moving averages hear phrases even on an unanalysed local cassette.
    // A new verse can lift the horizon. A single kick cannot move the car.
    const energy=clamp(levels.energy)*clamp(levels.gate);
    fast=ease(fast,energy,dt,1.8);slow=ease(slow,energy,dt,9);
    const swell=clamp(fast*.8+(fast-slow)*1.3);
    mix.phrase=ease(mix.phrase,swell,dt,2.4);
    mix.pulse=ease(mix.pulse,clamp(levels.bass)*clamp(levels.gate),dt,reduced?.95:.18);
    const inTunnel=!!state.roadCovered;
    if(wasCovered&&!inTunnel&&mix.tunnel>.5)exitTime=0;
    wasCovered=inTunnel;exitTime+=dt;
    mix.tunnel=ease(mix.tunnel,inTunnel?1:0,dt,.65);
    mix.exit=ramp(0,2.4,exitTime)*(1-ramp(3,11,exitTime));
    const water=state.roadZone==='Coast road'||state.roadSegment==='overlook';
    mix.bay=ease(mix.bay,water?1:0,dt,3.2);
    mix.runout=ease(mix.runout,state.songDrive?.phase==='runout'?1:0,dt,3);
    mix.mushrooms=clamp(mushrooms);mix.dmt=clamp(dmt,1.5);
    for(const key of ['cannabis','lsd']){
      const left=sessions[key]=Math.max(0,sessions[key]-dt);
      const age=duration[key]-left;
      // Longer rests between crests on the five-minute side.
      const rest=key==='lsd'?Math.sin(mix.clock*.12)**8:0;
      const target=ramp(0,key==='lsd'?17:8,age)*ramp(0,24,left)*depth*(1-.33*rest);
      mix[key]=ease(mix[key],target,dt,left?1.25:2.8);
      if(!left&&mix[key]<.0001)mix[key]=0;
    }
    const glow=Math.max(mix.lsd,mix.dmt*.6,mix.mushrooms*.55,mix.cannabis*.32);
    mix.afterglow=ease(mix.afterglow,glow,dt,glow>mix.afterglow?5:14);
    if(mix.afterglow<.0001&&!glow)mix.afterglow=0;
    return mix;
  }
  return {mix,toggle,clear,update,setDepth:value=>{depth=clamp(value);},
    diagnostics:()=>({...mix,remaining:{...sessions},depth,reduced})};
}
