const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const ease=(value,target,rate,dt)=>value+(target-value)*(1-Math.exp(-dt*rate));

// The manual amount is applied once to the evolving storm. Consumers use the
// shared intensity; partial/minimal scenes fall back to the selected amount.
export const rainAmount=(s={})=>s.rain===false?0:clamp(Number.isFinite(s.rainAmount)?s.rainAmount:1);
export const rainIntensity=(s={})=>rainAmount(s)>0?clamp(Number.isFinite(s.weatherIntensity)?s.weatherIntensity:rainAmount(s)):0;

// One weather clock feeds glass, falling water, road response and sound. Shelter
// affects exposure, not the storm outside the tunnel's mouth.
export function createDriveWeather(){
  let wetness=.88,exposure=1,intensity=.78,gust=0;
  function update(s,dt,time){
    dt=clamp(Number.isFinite(dt)?dt:0,0,.1);
    time=Number.isFinite(time)?time:0;
    const directed=!!(s.songDrive?.active&&Number.isFinite(s.songDrive.rain));
    const amount=rainAmount(s),raining=amount>0;
    let storm=raining?(directed?clamp(s.songDrive.rain):clamp(.76+Math.sin(time*.047)*.13+Math.sin(time*.113+.8)*.09)):0;
    // A listening slip briefly recalls the old rain through the current
    // weather limits. The physical rain switch always takes precedence.
    if(s.rememberedRain){
      const memory=s.rememberedRain;
      memory.seconds-=dt;
      if(!raining||memory.seconds<=0)s.rememberedRain=null;
      else storm+=(clamp(memory.value/amount)-storm)*clamp(memory.seconds/8);
    }
    // A song phrase can steer weather, but water takes time to arrive or ease.
    // The manual rain switch still stops new droplets immediately below.
    intensity=ease(intensity,storm,directed?.18:1.4,dt);
    gust=ease(gust,raining?clamp(.5+Math.sin(time*.29)*.32+Math.sin(time*.073+2)*.18):0,1.8,dt);
    exposure=ease(exposure,s.roadCovered?.035:1,4,dt);
    const wetTarget=s.roadCovered?.24:raining?.12+amount*((directed?.64+storm*.20:.9)-.12):.12;
    wetness=ease(wetness,wetTarget,s.roadCovered?.18:raining?.025:.003,dt);
    Object.assign(s,{weatherIntensity:raining?intensity*amount:0,weatherGust:gust*amount,
      weatherWindX:raining?(1.2+gust*2.8)*Math.sin(time*.061+.6):0,
      weatherWindZ:raining?Math.cos(time*.043)*(.7+gust*1.4):0,
      weatherExposure:exposure,roadWetness:wetness});
    return s;
  }
  return{update,diagnostics:()=>({intensity,gust,exposure,wetness})};
}

// Suspension is visual body motion. It never offsets the seated/tracked camera.
export function createBodyDynamics(){
  let speed=0,pitch=0,roll=0,heave=0,impact=0;
  function update(s,dt,time){
    dt=clamp(Number.isFinite(dt)?dt:0,0,.1);
    time=Number.isFinite(time)?time:0;
    const velocity=(Number.isFinite(s.speed)?s.speed:0)/3.6,acceleration=dt>0?clamp((velocity-speed)/dt,-9,6):0;
    speed=velocity;
    const travel=Number.isFinite(s.travel)?s.travel:0;
    const moving=clamp(Math.abs(velocity)/14),rough=Math.sin(travel*3.8)*Math.sin(travel*.71);
    pitch=ease(pitch,acceleration*.0015+rough*moving*.0007,7,dt);
    roll=ease(roll,-clamp(Number.isFinite(s.steer)?s.steer:0,-1,1)*moving*.012,5,dt);
    heave=ease(heave,rough*moving*.003+Math.sin(time*19)*moving*.0004,12,dt);
    impact=ease(impact,s.bumped?1:0,s.bumped?20:6,dt);
    return{pitch:pitch+impact*.006,roll,heave:heave-impact*.004,roadPulse:Math.abs(rough)*moving*.09};
  }
  return{update,diagnostics:()=>({pitch,roll,heave,trackedCameraMotion:false})};
}
