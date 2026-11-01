// Vehicle acoustics live beside the head unit, never inside its analysis bus.
// Weather is generated once; engine recordings load locally after a user gesture.
import {lowpassNoiseBuffer} from './audioFilters.js';
import {createEngineAudio} from './engineAudio.js';
import {rainIntensity} from './driveWeather.js';
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const finite=(n,fallback=0)=>Number.isFinite(n)?n:fallback;

export function driveSoundMix(s={},time=0){
  const speed=clamp(Math.abs(finite(s.speed))/100),load=clamp(finite(s.throttle)+(s.cruise?.22:0));
  const open=clamp(((s.window?1:0)+(s.windowDriver?1:0)+(s.doorL?1.5:0)+(s.doorR?1.5:0)+(s.ttopL===false?1.4:0)+(s.ttopR===false?1.4:0))/3);
  const covered=!!s.roadCovered,rain=rainIntensity(s),wet=clamp(finite(s.roadWetness,rain===0?.22:.85));
  const gust=clamp(finite(s.weatherGust,.2)),running=!!s.ignition&&finite(s.fuel,1)>0;
  const rpm=running?clamp(finite(s.rpm,780),600,7000):0;
  const coast=running&&speed>.08&&load<.08;
  const harbor=/harbor|coast|overlook/i.test(s.roadZone||'');
  return{
    speed,load,open,covered,rain,wet,rpm,running,coast,
    firingHz:rpm/20,
    engine:running?.023+load*.027+rpm/7000*.013:0,
    engineCutoff:135+load*430+open*560+rpm*.035,
    intake:running?load*load*(.009+speed*.012):0,
    transmission:running&&s.gear==='R'?.011*speed:0,
    tire:Math.pow(speed,.85)*(.018+wet*.034),
    tireCutoff:850+speed*2700+wet*1500,
    wind:Math.pow(speed,1.65)*(.008+open*.052)*(1+gust*.45),
    windCutoff:450+open*2600+gust*400,
    exteriorCutoff:covered?900+open*2600:1450+open*9500,
    glassRain:rain*(covered?.025:1)*(.034+open*.025),
    roofRain:rain*(covered?.018:1)*(s.ttopL===false&&s.ttopR===false?.12:1)*.025,
    exteriorRain:rain*(covered?.03:1)*(.006+open*.035),
    ambience:(covered?.002:harbor?.016:.005)*(1+open*2.2),
    sea:harbor&&!covered?(.010+open*.018)*(.75+.25*Math.sin(time*.32)):0,
    reverb:covered?.27:.005,
    pan:clamp(((s.window?1:0)+(s.doorR?1:0))-((s.windowDriver?1:0)+(s.doorL?1:0)),-1,1)*.45,
  };
}

export function createDriveSoundscape(ctx,master){
  let seed=0x31c0a57;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const gain=(value=0)=>{const node=ctx.createGain();node.gain.value=value;return node;};
  const filter=(type,hz,Q=.7)=>{const node=ctx.createBiquadFilter();node.type=type;node.frequency.value=hz;node.Q.value=Q;return node;};
  const noise=(seconds=2,stereo=false)=>{
    const buffer=ctx.createBuffer(stereo?2:1,Math.floor(ctx.sampleRate*seconds),ctx.sampleRate);
    for(let c=0;c<buffer.numberOfChannels;c++){
      const data=buffer.getChannelData(c);let brown=0;
      for(let i=0;i<data.length;i++){const white=random()*2-1;brown=(brown+white*.025)/1.025;data[i]=stereo?white*.55+brown:white;}
    }
    return buffer;
  };
  const loop=(buffer,destination)=>{const source=ctx.createBufferSource();source.buffer=buffer;source.loop=true;source.connect(destination);source.start();return source;};
  const oscillator=(type,hz,destination)=>{const node=ctx.createOscillator();node.type=type;node.frequency.value=hz;node.connect(destination);node.start();return node;};
  const set=(parameter,value,tc=.12)=>parameter.setTargetAtTime(value,ctx.currentTime,tc);
  const vehicle=gain(1),exterior=gain(1),exteriorTone=filter('lowpass',1450),exteriorPan=ctx.createStereoPanner();
  vehicle.connect(master);exterior.connect(exteriorTone);exteriorTone.connect(exteriorPan);exteriorPan.connect(master);
  const recordedEngine=createEngineAudio(ctx,vehicle);
  // A short, decorrelated tunnel impulse: early wall returns and a soft tail.
  const impulse=ctx.createBuffer(2,Math.floor(ctx.sampleRate*1.45),ctx.sampleRate);
  for(let c=0;c<2;c++){
    const samples=impulse.getChannelData(c);
    for(let i=0;i<samples.length;i++){const t=i/ctx.sampleRate;samples[i]=(random()*2-1)*Math.exp(-t*5.8)*.15*Math.min(1,t/.025);}
    for(const [delay,level] of [[.057,.65],[.103,.36],[.169,.2],[.257,.1]])samples[Math.floor((delay+c*.003)*ctx.sampleRate)]+=level;
  }
  const tunnel=ctx.createConvolver(),tunnelSend=gain();tunnel.buffer=impulse;
  vehicle.connect(tunnel);exteriorTone.connect(tunnel);tunnel.connect(tunnelSend);tunnelSend.connect(master);
  const engineTone=filter('lowpass',250),engineLevel=gain(),exhaustLevel=gain(.32),crankLevel=gain(.18);
  engineTone.connect(engineLevel);engineLevel.connect(vehicle);exhaustLevel.connect(engineTone);crankLevel.connect(engineTone);
  const engine=oscillator('sawtooth',39,engineTone),exhaust=oscillator('triangle',78,exhaustLevel),crank=oscillator('sine',13,crankLevel);
  const intakeTone=filter('bandpass',1100,.5),intakeLevel=gain();loop(noise(2.17),intakeTone);intakeTone.connect(intakeLevel);intakeLevel.connect(vehicle);
  const gearLevel=gain(),gear=oscillator('sine',210,gearLevel);gearLevel.connect(vehicle);
  const tireTone=filter('bandpass',1800,.45),tireLevel=gain();loop(noise(2.39,true),tireTone);tireTone.connect(tireLevel);tireLevel.connect(vehicle);
  const windTone=filter('lowpass',1000),windLevel=gain();loop(noise(3.11,true),windTone);windTone.connect(windLevel);windLevel.connect(exterior);
  const glassTone=filter('highpass',1800,.4),glassLevel=gain();loop(noise(2.71,true),glassTone);glassTone.connect(glassLevel);glassLevel.connect(vehicle);
  const roofTone=filter('bandpass',480,.75),roofLevel=gain();loop(noise(2.93),roofTone);roofTone.connect(roofLevel);roofLevel.connect(vehicle);
  const rainTone=filter('highpass',2400),rainLevel=gain();loop(noise(3.17,true),rainTone);rainTone.connect(rainLevel);rainLevel.connect(exterior);
  const ambienceTone=filter('bandpass',280,.5),ambienceLevel=gain();loop(noise(4.13,true),ambienceTone);ambienceTone.connect(ambienceLevel);ambienceLevel.connect(exterior);
  // Vivaldi's native 420 Hz lowpass becomes nonfinite after a few seconds;
  // fading the sea in then poisons the entire shared output. This timbre is
  // fixed, so bake it once into the loop instead of filtering it at runtime.
  const seaLevel=gain();loop(lowpassNoiseBuffer(noise(4.73,true),420),seaLevel);seaLevel.connect(exterior);
  const splashBuffer=noise(.48,true),tapBuffer=noise(.055),wipeBuffer=noise(.2);
  const counters={puddles:0,wiperSwishes:0,switches:0,roofTaps:0,exteriorEvents:0};
  let mix=driveSoundMix(),lastTime=ctx.currentTime,lastTravel=null,lastPuddleCell=null,lastRoofAt=-1,nextRoof=.23,wiperPhase=0,lastWiperTurn=0;
  let lastIgnition=null,lastGear=null,lastSwitches=null,initialized=false;
  const heardEvents=new Set(),eventOrder=[];

  function transient(buffer,level,hz,duration,pan=0,delay=0,destination=vehicle){
    if(level<=0)return;
    const t=ctx.currentTime+delay,source=ctx.createBufferSource(),tone=filter('bandpass',hz,.65),volume=gain(),panner=ctx.createStereoPanner();
    source.buffer=buffer;panner.pan.value=pan;
    volume.gain.setValueAtTime(.0001,t);volume.gain.linearRampToValueAtTime(level,t+.006);volume.gain.exponentialRampToValueAtTime(.0001,t+duration);
    source.connect(tone);tone.connect(volume);volume.connect(panner);panner.connect(destination);
    source.onended=()=>{source.disconnect();tone.disconnect();volume.disconnect();panner.disconnect();};source.start(t);source.stop(t+duration+.02);
  }
  function note(hz,level,duration,pan=0,delay=0,type='sine',destination=vehicle){
    const t=ctx.currentTime+delay,node=ctx.createOscillator(),volume=gain(),panner=ctx.createStereoPanner();node.type=type;node.frequency.value=hz;panner.pan.value=pan;
    volume.gain.setValueAtTime(.0001,t);volume.gain.linearRampToValueAtTime(Math.max(.0002,level),t+.025);volume.gain.exponentialRampToValueAtTime(.0001,t+duration);
    node.connect(volume);volume.connect(panner);panner.connect(destination);
    node.onended=()=>{node.disconnect();volume.disconnect();panner.disconnect();};node.start(t);node.stop(t+duration+.03);
  }
  function update(s){
    const now=ctx.currentTime,dt=clamp(now-lastTime,0,.1);lastTime=now;mix=driveSoundMix(s,now);
    const engineFallback=recordedEngine.update(mix);
    set(engine.frequency,Math.max(1,mix.firingHz),.1);set(exhaust.frequency,Math.max(1,mix.firingHz*2.01),.1);set(crank.frequency,Math.max(1,mix.rpm/60),.1);
    set(engineLevel.gain,mix.engine*engineFallback,.09);set(engineTone.frequency,mix.engineCutoff,.15);set(intakeLevel.gain,mix.intake);set(intakeTone.frequency,800+mix.load*1100+mix.rpm*.12);
    set(gearLevel.gain,mix.transmission);set(gear.frequency,180+mix.speed*1200);
    set(tireLevel.gain,mix.tire);set(tireTone.frequency,mix.tireCutoff);
    set(windLevel.gain,mix.wind,.3);set(windTone.frequency,mix.windCutoff,.3);set(exteriorTone.frequency,mix.exteriorCutoff,.35);set(exteriorPan.pan,mix.pan,.2);
    set(glassLevel.gain,mix.glassRain,.35);set(roofLevel.gain,mix.roofRain,.35);set(rainLevel.gain,mix.exteriorRain,.35);
    set(ambienceLevel.gain,mix.ambience,.8);set(seaLevel.gain,mix.sea,.8);set(tunnelSend.gain,mix.reverb,.35);
    // Mechanical changes produce one event; the initial state stays quiet.
    const switches=[s.lights,s.wipers,s.fan,s.window,s.windowDriver,s.doorL,s.doorR,s.ttopL,s.ttopR,s.defrost,s.recirc,s.mapLight,s.gear].join('|');
    if(lastSwitches!==null&&switches!==lastSwitches){transient(tapBuffer,.043,1600,.045,-.2);counters.switches++;}
    lastSwitches=switches;
    if(lastIgnition!==null&&s.ignition&&!lastIgnition&&engineFallback){transient(wipeBuffer,.045,150,.2);note(96,.02,.32,0,.08,'triangle');}
    if(lastGear!==null&&s.gear!==lastGear){transient(tapBuffer,.052,240,.07,.2);}
    lastIgnition=!!s.ignition;lastGear=s.gear;
    // Half-cycle swishes follow the same angular rates as the physical wipers.
    // Their rubber gets drier and squeakier as the rain eases; the sound remains local.
    const nextWiperPhase=Number.isFinite(s.wiperPhase)?s.wiperPhase:wiperPhase+(s.wipers?dt*(s.wipers===2?3.4:1.9):0);
    const turn=Math.floor((nextWiperPhase+Math.PI/2)/Math.PI);
    if(s.wipers&&s.ignition&&turn!==lastWiperTurn&&initialized&&Math.abs(nextWiperPhase-wiperPhase)<Math.PI){const dry=1-mix.rain;transient(wipeBuffer,.035+dry*.014,520+dry*1000,.18,turn%2?-.25:.25);counters.wiperSwishes++;}
    wiperPhase=nextWiperPhase;lastWiperTurn=turn;
    // Stable route-space puddles; a teleport cannot generate a burst of old impacts.
    const travel=finite(s.travel),cell=Math.floor(travel/17.5);
    if(lastTravel!==null&&Math.abs(travel-lastTravel)<8&&cell!==lastPuddleCell&&mix.speed>.08&&mix.wet>.45&&!mix.covered){
      const hash=Math.sin(cell*127.1+Math.floor(finite(s.x)*.1)*311.7)*43758.5453;
      if(hash-Math.floor(hash)>.4){const level=mix.speed*mix.wet*.12;transient(splashBuffer,level,1100,.36,-.7);transient(splashBuffer,level*.85,1350,.32,.7,.045);counters.puddles++;}
    }
    lastTravel=travel;lastPuddleCell=cell;
    if(!mix.covered&&mix.rain>.15&&now-lastRoofAt>nextRoof){
      lastRoofAt=now;nextRoof=(.12+random()*.4)/(.4+mix.rain);
      if(s.ttopL!==false||s.ttopR!==false){transient(tapBuffer,(.005+random()*.009)*mix.rain,380+random()*950,.045,random()*1.4-.7);counters.roofTaps++;}
    }
    const event=s.ambientEvent;
    if(event?.id&&!heardEvents.has(event.id)){
      heardEvents.add(event.id);eventOrder.push(event.id);if(eventOrder.length>32)heardEvents.delete(eventOrder.shift());
      const pan=clamp(finite(event.pan),-1,1),attenuation=1/Math.max(1,finite(event.distance,50)/30);
      if(event.kind==='ship'){note(82,.09*attenuation,2.1,pan,0,'triangle',exterior);note(123,.045*attenuation,2.3,pan,.12,'sine',exterior);}
      else if(event.kind==='train'){for(let i=0;i<5;i++)transient(wipeBuffer,.06*attenuation,360,.18,pan,i*.28,exterior);}
      else if(event.kind==='truck'){transient(splashBuffer,.11*attenuation,450,.45,pan,0,exterior);}
      counters.exteriorEvents++;
    }
    initialized=true;
  }
  return {update,diagnostics:()=>({synthesized:true,recordedEngine:recordedEngine.diagnostics(),musicBusIsolated:true,layers:12,...mix,wiperPhase,events:{...counters}})};
}
