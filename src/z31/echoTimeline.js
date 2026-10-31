// A bounded phrase history shared by the real facades and their earlier reflection.
// Only the light has a delayed clock: head tracking and scene transforms stay current.
export const ECHO_LEAD = 1.2;
export const ECHO_LIFE = 16;
export const ECHO_CAPACITY = 3;
export const ECHO_SPEED = 72;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const finite = (v, fallback=0) => Number.isFinite(v)?v:fallback;
export function echoOptions(values={}){
  return {lead:clamp(finite(values.echoLead,ECHO_LEAD),.2,2.5),speed:clamp(finite(values.echoSpeed,ECHO_SPEED),24,180),
    duration:clamp(finite(values.echoDuration,1),.5,2),radius:clamp(finite(values.echoRadius,900),120,1400),
    sensitivity:clamp(finite(values.echoSensitivity,.6),0,1),auto:values.echoAuto!==false,
    pulseIntensity:clamp(finite(values.echoPulseIntensity,1),0,2),threshold:clamp(finite(values.echoThreshold,.05),0,1)};
}

// Capture the car at emission. A moving driver leaves the wave behind in the
// environment rather than towing a projected light cue ahead of the bonnet.
export function projectEchoCue(state={}) {
  return {...state,x:finite(state.x),z:finite(state.z),y:finite(state.roadHeight)+.7};
}

export function createEchoTimeline({projectPose=state=>state,getOptions=()=>echoOptions()}={}) {
  const events = Array.from({length:ECHO_CAPACITY}, () => ({x:0,y:.7,z:0,born:-100,strength:0,bend:0,heading:0}));
  const previousSpectrum=new Float32Array(16);
  let time=0,enabled=false,head=0,lastCue=-100,phrase=null,track=null,mediaTime=null,total=0;
  let source='manual',energy=0,slowEnergy=0,previousEnergy=0,previousDrop=0,previousBeatAge=10,audible=false;
  function clear() { for(const event of events) event.strength=0; phrase=null; track=null;mediaTime=null;previousSpectrum.fill(0);slowEnergy=0;previousEnergy=0;previousDrop=0;previousBeatAge=10;audible=false;source='manual'; }
  function setEnabled(value) { enabled=!!value; if(!enabled) {clear();lastCue=-100;} }
  function trigger(state={},strength=1) {
    const amount=clamp(finite(strength,1),0,2);
    if(!enabled || amount===0 || time-lastCue<.65) return false;
    const cue=projectPose(state,getOptions());
    Object.assign(events[head],{x:cue.x||0,y:finite(cue.y,.7),z:cue.z||0,born:time,
      strength:amount,bend:clamp(cue.steer||0,-1,1),heading:cue.heading||0});
    head=(head+1)%ECHO_CAPACITY;lastCue=time;total++;return true;
  }
  function update(dt,state={},music={},paused=false,levels=null) {
    if(paused || !enabled) return;
    const delta=clamp(finite(dt),0,.1);time+=delta;
    const options=getOptions(),life=Math.max(ECHO_LIFE,options.radius/options.speed+options.lead+1.8*options.duration);
    for(const event of events) if(time-event.born>life) event.strength=0;
    const selection=state.source==='radio'?`${state.band}:${state[state.band]}`:state.tapeIndex;
    const nextTrack=`${state.source}:${selection}:${music.trackId}`;
    const seek=mediaTime!==null && music.playing && (music.time<mediaTime-.05 || music.time-mediaTime>Math.max(.4,dt*4));
    if((track!==null && nextTrack!==track)||seek) clear();
    track=nextTrack;mediaTime=music.playing?music.time:null;
    if(levels){
      let flux=0,spectralEnergy=0;
      for(let i=0;i<previousSpectrum.length;i++){
        const value=clamp(finite(levels.spectrum?.[i]),0,1);
        flux+=Math.max(0,value-previousSpectrum[i]);spectralEnergy+=value;
        previousSpectrum[i]=value;
      }
      flux/=previousSpectrum.length;spectralEnergy/=previousSpectrum.length;
      energy=clamp(Math.max(finite(levels.energy),spectralEnergy*.75),0,1);
      const on=clamp(finite(levels.gate),0,1)>.02&&energy>Math.max(.025,options.threshold)&&state.ignition!==false&&!state.muted&&state.volume!==0&&(state.source==='radio'||state.tape!==false);
      const beatAge=finite(levels.beatAge,10),drop=clamp(finite(levels.drop),0,1);
      const onset=beatAge<previousBeatAge&&finite(levels.accent)>.2;
      const sensitivity=1.6-options.sensitivity;
      const changed=flux>.026*sensitivity||(energy-slowEnergy>.12*sensitivity&&energy>previousEnergy+.012)||drop-previousDrop>.15*sensitivity;
      // Preserve enough residence time in the three slots for the delayed wall
      // answer to become visible; the spectral weave still reacts every frame.
      const residence=Math.max(1.1,(options.radius/options.speed+options.lead+1.8*options.duration)/ECHO_CAPACITY);
      if(options.auto&&options.pulseIntensity>0&&on&&time-lastCue>=residence&&(!audible||changed||onset))trigger(state,(.35+energy*.5+Math.min(.15,flux*energy*2+drop*.15))*options.pulseIntensity);
      slowEnergy+=(energy-slowEnergy)*(1-Math.exp(-delta/1.4));
      previousEnergy=energy;previousDrop=drop;previousBeatAge=beatAge;audible=on;
      source=options.auto&&options.pulseIntensity>0&&on?'music · spectrum, energy and onsets':'manual';phrase=null;
      return;
    }
    energy=clamp(finite(music.energy),0,1);source='manual';
    if(!options.auto || options.pulseIntensity<=0 || energy<=Math.max(.025,options.threshold) || state.ignition===false || state.muted || state.volume===0 || state.tape===false&&state.source!=='radio' || !music.playing || music.status!=='ready' || !(music.bpm>0) || music.confidence<.25) {phrase=null;return;}
    const nextPhrase=Math.floor(music.time/(8*60/music.bpm));
    if(phrase!==nextPhrase) {
      phrase=nextPhrase;
      trigger(state,(.55+energy*.45)*options.pulseIntensity);
    }
    source='tape · eight-beat phrases';
  }
  return {events,setEnabled,trigger,update,get time(){return time;},get enabled(){return enabled;},
    diagnostics:()=>({enabled,time,leadSeconds:getOptions().lead,waveSpeed:getOptions().speed,persistence:getOptions().duration,automatic:getOptions().auto,pulseIntensity:getOptions().pulseIntensity,pulseThreshold:getOptions().threshold,activePhrases:events.filter(e=>e.strength>0).length,
      totalPhrases:total,capacity:ECHO_CAPACITY,source,musicEnergy:energy})};
}
