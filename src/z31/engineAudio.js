// Short, locally bundled CC BY 3.0 recordings; see /audio-credits.html.
// Allocated only with the head unit's gesture-created AudioContext. Engine audio
// joins the vehicle/master bus, never the music spectrum or Bodysonic analyser.
export const ENGINE_CLIPS=Object.freeze({
  startup:'/audio/engine/300zx-startup.wav',
  idle:'/audio/engine/300zx-idle.wav',
  acceleration:'/audio/engine/300zx-acceleration.wav',
});
const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,value));
const finite=(value,fallback)=>Number.isFinite(value)?value:fallback;

export function engineSampleMix(mix={}){
  const running=!!mix.running,rpm=clamp(finite(mix.rpm,780),600,7000),load=clamp(finite(mix.load,0)),open=clamp(finite(mix.open,0));
  // Bring the rev loop in earlier under load. Lift-off softens the induction
  // sound while pitch stays coupled to the tach, even during engine braking.
  const x=clamp((rpm-1050+load*240)/1650),blend=x*x*(3-2*x);
  const overrun=clamp((rpm-1000)/1250)*clamp(1-load/.18);
  const level=running?(.16+load*.12+open*.06)*(1-.24*overrun):0;
  return{idle:Math.cos(blend*Math.PI/2)*level,acceleration:Math.sin(blend*Math.PI/2)*level,
    idleRate:clamp(rpm/780,.7,3.5),accelerationRate:clamp(rpm/3000,.35,2.35),cutoff:650+load*1500+open*2200-overrun*190};
}

export function createEngineAudio(ctx,destination,{loadBuffer}={}){
  const bus=ctx.createBiquadFilter();bus.type='lowpass';bus.frequency.value=650;bus.Q.value=.55;bus.connect(destination);
  const loopEnvelope=ctx.createGain();loopEnvelope.gain.value=1;loopEnvelope.connect(bus);
  const levels={},sources={},buffers={};
  for(const id of ['idle','acceleration']){levels[id]=ctx.createGain();levels[id].gain.value=0;levels[id].connect(loopEnvelope);}
  let status='loading',error=null,disposed=false,lastRunning=false,current={},startup=null,pendingStart=null;
  let starts=0,skippedLateStarts=0;
  const set=(parameter,value,tc=.08)=>parameter.setTargetAtTime(value,ctx.currentTime,tc);
  const load=loadBuffer||async function(url){
    const response=await fetch(url);if(!response.ok)throw new Error(`Engine audio ${response.status}: ${url}`);
    return ctx.decodeAudioData(await response.arrayBuffer());
  };
  function stopStartup(){
    if(!startup)return;
    const voice=startup;startup=null;
    loopEnvelope.gain.cancelScheduledValues(ctx.currentTime);set(loopEnvelope.gain,1,.03);
    set(voice.level.gain,0,.015);voice.source.stop(ctx.currentTime+.09);
  }
  function playStartup(){
    stopStartup();
    const source=ctx.createBufferSource(),level=ctx.createGain();source.buffer=buffers.startup;level.gain.value=.23;
    source.connect(level);level.connect(bus);
    // Schedule this with the audio clock: idle must arrive even if shader
    // compilation or a slow frame holds up the visual render loop.
    const now=ctx.currentTime,end=now+source.buffer.duration;
    const voice={source,level,crankEnd:now+.92,idleBlend:end-.35};startup=voice;starts++;
    loopEnvelope.gain.cancelScheduledValues(now);loopEnvelope.gain.setValueAtTime(0,now);
    loopEnvelope.gain.setValueAtTime(0,Math.max(now,end-.35));loopEnvelope.gain.linearRampToValueAtTime(1,end);
    source.onended=()=>{source.disconnect();level.disconnect();if(startup===voice)startup=null;};
    source.start();
  }
  function update(mix={}){
    if(disposed)return 1;
    current=mix;
    if(mix.running&&!lastRunning){
      pendingStart=ctx.currentTime;
      if(status==='ready'){playStartup();pendingStart=null;}
    }else if(!mix.running&&lastRunning){pendingStart=null;stopStartup();}
    lastRunning=!!mix.running;
    if(status!=='ready')return 1;
    // Preserve the recorded crank and catch. If the car is already pulling
    // away, crossfade to live RPM before the recording's long idle tail.
    const now=ctx.currentTime;
    if(startup&&now>=startup.crankEnd&&now<startup.idleBlend&&mix.rpm>1250&&mix.load>.15){
      startup.idleBlend=now;
      loopEnvelope.gain.cancelScheduledValues(now);
      set(loopEnvelope.gain,1,.075);
      set(startup.level.gain,0,.075);
    }
    const values=engineSampleMix(mix);
    for(const id of ['idle','acceleration']){
      set(levels[id].gain,values[id],mix.running?.045:.025);
      set(sources[id].playbackRate,values[`${id}Rate`],.045);
    }
    set(bus.frequency,values.cutoff,.07);
    return 0;
  }
  // All-or-nothing: a missing clip keeps the existing synthesized engine intact.
  const ready=Promise.all(Object.entries(ENGINE_CLIPS).map(async([id,url])=>[id,await load(url)]))
    .then(entries=>{
      if(disposed)return;
      for(const [id,buffer]of entries){if(!buffer?.duration)throw new Error(`Empty engine audio: ${id}`);buffers[id]=buffer;}
      for(const id of ['idle','acceleration']){
        const source=ctx.createBufferSource();source.buffer=buffers[id];source.loop=true;source.connect(levels[id]);source.start();sources[id]=source;
      }
      status='ready';
      if(current.running&&pendingStart!==null){
        if(ctx.currentTime-pendingStart<1.5)playStartup();else skippedLateStarts++;
      }
      pendingStart=null;update(current);
    }).catch(cause=>{if(!disposed){status='fallback';error=cause.message||String(cause);}});
  function dispose(){
    if(disposed)return;disposed=true;status='disposed';pendingStart=null;
    if(startup){startup.source.stop();startup=null;}
    for(const [id,source]of Object.entries(sources)){source.stop();source.disconnect();delete sources[id];}
    for(const level of Object.values(levels))level.disconnect();loopEnvelope.disconnect();bus.disconnect();
  }
  return{update,ready,dispose,diagnostics:()=>({status,error,starts,skippedLateStarts,starting:!!startup,
    loops:Object.keys(sources).length,source:'Nissan 300ZX Z32 / Bruh DoIt / CC BY 3.0',...engineSampleMix(current)})};
}
