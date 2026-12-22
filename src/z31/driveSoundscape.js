// Vehicle acoustics live beside the head unit, never inside its analysis bus.
// Weather is generated once; engine recordings load locally after a user gesture.
import {lowpassNoiseBuffer} from './audioFilters.js';
import {createEngineAudio} from './engineAudio.js';
import {rainIntensity} from './driveWeather.js';
import {createCabinMechanics} from './cabinMechanics.js';
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const finite=(n,fallback=0)=>Number.isFinite(n)?n:fallback;

function passingVehicle(s,open,wet){
  const pass=s.bridgePass;
  if(!pass||!Number.isFinite(pass.distance)||pass.distance>=155)return null;
  const distance=Math.max(0,pass.distance),near=clamp((155-distance)/125);
  const attenuation=near*near*(3-2*near)*30/Math.max(30,distance)*clamp(finite(pass.visibility,1));
  const speed=clamp(finite(pass.speed),0,120);
  // The opposing carriageway approaches on the far side of the canal gap.
  // Project relative speed along the bearing for a continuous pitch change.
  const closing=clamp((speed+finite(s.speed))/3.6,-65,65)*clamp(finite(pass.front),-1,1);
  const shift=343/(343-closing),truck=pass.kind==='truck';
  return {
    level:attenuation*(truck?.092:.068)*(1+open*1.45),
    pan:clamp(finite(pass.pan),-1,1),
    motorHz:((truck?58:92)+speed*.44)*shift,
    tireHz:(660+850*wet+speed*5)*shift
  };
}

export function driveSoundMix(s={},time=0){
  const speed=clamp(Math.abs(finite(s.speed))/100),load=clamp(finite(s.engineLoad,finite(s.throttle)+(s.cruise?.22:0)));
  const open=clamp(((s.window?1:0)+(s.windowDriver?1:0)+(s.doorL?1.5:0)+(s.doorR?1.5:0)+(s.ttopL===false?1.4:0)+(s.ttopR===false?1.4:0))/3);
  const covered=!!s.roadCovered,rain=rainIntensity(s),wet=clamp(finite(s.roadWetness,rain===0?.22:.85));
  const gust=clamp(finite(s.weatherGust,.2)),running=!!s.ignition&&finite(s.fuel,1)>0;
  const rpm=running?clamp(finite(s.rpm,780),600,7000):0;
  const coast=running&&speed>.08&&load<.08;
  const harbor=clamp(finite(s.harborExposure,/harbor|coast|overlook/i.test(s.roadZone||'')?1:0));
  return{
    speed,load,open,covered,rain,wet,rpm,running,coast,pass:passingVehicle(s,open,wet),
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
    ambience:(covered?.002:.005+harbor*.011)*(1+open*2.2),
    sea:covered?0:harbor*(.010+open*.018)*(.75+.25*Math.sin(time*.32)),
    reverb:covered?.27:.005,
    pan:clamp(((s.window?1:0)+(s.doorR?1:0))-((s.windowDriver?1:0)+(s.doorL?1:0)),-1,1)*.45,
  };
}

// A short tread slap and a damped low body resonance. Bake once per axle,
// keeping contact sounds on the vehicle bus even when the window is open.
function jointBuffer(ctx,tap,hz){
  const buffer=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.18),ctx.sampleRate);
  const samples=buffer.getChannelData(0),noise=tap.getChannelData(0);
  for(let i=0;i<samples.length;i++){
    const t=i/ctx.sampleRate,phase=2*Math.PI*hz*(t+.006*(1-Math.exp(-90*t)));
    const thud=Math.sin(phase)*Math.exp(-34*t)+.23*Math.sin(phase*2.4)*Math.exp(-65*t);
    samples[i]=Math.min(1,t/.002)*(.7*thud+.18*(noise[i]??0)*Math.exp(-150*t));
  }
  return buffer;
}

export function createDriveSoundscape(ctx,master,exteriorOutput=master){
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
  vehicle.connect(master);exterior.connect(exteriorTone);exteriorTone.connect(exteriorPan);exteriorPan.connect(exteriorOutput);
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
  const tireTone=filter('bandpass',1800,.45),tireLevel=gain(),tireBuffer=noise(2.39,true);loop(tireBuffer,tireTone);tireTone.connect(tireLevel);tireLevel.connect(vehicle);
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
  const mechanics=createCabinMechanics();
  const counters={puddles:0,wiperSwishes:0,switches:0,roofTaps:0,exteriorEvents:0,jointThumps:0,coolingTicks:0,latchRattles:0,deckStops:0,ferryReplies:0};
  let joints,lastJointId;
  let mix=driveSoundMix(),lastTime=ctx.currentTime,lastTravel=null,lastPuddleCell=null,lastRoofAt=-1,nextRoof=.23,wiperPhase=0,lastWiperTurn=0;
  let lastIgnition=null,lastGear=null,lastSwitches=null,initialized=false;
  const heardEvents=new Set(),eventOrder=[];

  // One temporary voice follows the closest vehicle and shares the tire
  // sample. The exterior bus supplies window muffling and master mute.
  let passing;
  function updatePass(pass){
    if(!pass){
      if(!passing)return;
      const {level,pan,tires,motor}=passing;
      set(level.gain,0,.06);
      tires.onended=()=>pan.disconnect();
      tires.stop(ctx.currentTime+.42);motor.stop(ctx.currentTime+.42);
      passing=null;
      return;
    }
    if(!passing){
      const level=gain(),pan=ctx.createStereoPanner(),tone=filter('bandpass',pass.tireHz,.8),body=gain(.19);
      tone.connect(level);body.connect(level);level.connect(pan);pan.connect(exterior);
      passing={level,pan,tone,tires:loop(tireBuffer,tone),motor:oscillator('triangle',pass.motorHz,body)};
    }
    set(passing.level.gain,pass.level,.09);set(passing.pan.pan,pass.pan,.075);
    set(passing.motor.frequency,pass.motorHz,.065);set(passing.tone.frequency,pass.tireHz,.065);
  }

  function transient(buffer,level,hz,duration,pan=0,delay=0,destination=vehicle){
    if(level<=0)return;
    const t=ctx.currentTime+delay,source=ctx.createBufferSource(),tone=filter('bandpass',hz,.65),volume=gain(),panner=ctx.createStereoPanner();
    source.buffer=buffer;panner.pan.value=pan;
    volume.gain.setValueAtTime(.0001,t);volume.gain.linearRampToValueAtTime(level,t+.006);volume.gain.exponentialRampToValueAtTime(.0001,t+duration);
    source.connect(tone);tone.connect(volume);volume.connect(panner);panner.connect(destination);
    source.onended=()=>{source.disconnect();tone.disconnect();volume.disconnect();panner.disconnect();};source.start(t);source.stop(t+duration+.02);
  }
  function note(hz,level,duration,pan=0,delay=0,type='sine',destination=vehicle,sustain=0){
    const t=ctx.currentTime+delay,node=ctx.createOscillator(),volume=gain(),panner=ctx.createStereoPanner();node.type=type;node.frequency.value=hz;panner.pan.value=pan;
    volume.gain.setValueAtTime(.0001,t);volume.gain.linearRampToValueAtTime(Math.max(.0002,level),t+.025);
    if(sustain){
      node.frequency.setValueAtTime(hz*.969,t);
      node.frequency.linearRampToValueAtTime(hz,t+.034);
      node.frequency.linearRampToValueAtTime(hz*.994,t+sustain);
      volume.gain.linearRampToValueAtTime(level*.88,t+sustain);
    }
    volume.gain.exponentialRampToValueAtTime(.0001,t+duration);
    node.connect(volume);volume.connect(panner);panner.connect(destination);
    node.onended=()=>{node.disconnect();volume.disconnect();panner.disconnect();};node.start(t);node.stop(t+duration+.03);
  }
  let lastHorn=-1;
  function horn(){
    if(ctx.currentTime-lastHorn<.14)return;
    lastHorn=ctx.currentTime;
    transient(tapBuffer,.036,920,.046,-.12);
    // Two slightly staggered diaphragms, heard back through the firewall.
    // Use the vehicle bus so the tunnel and the cassette stay independent.
    for(const [root,delay,pan] of [[220,.008,-.13],[276,.021,.13]]){
      note(root,.04,.33,pan,delay,'triangle',vehicle,.16);
      note(root*2,.025,.31,pan,delay,'sine',vehicle,.15);
      note(root*3,.012,.26,pan,delay,'sine',vehicle,.145);
    }
    transient(tapBuffer,.028,600,.06,-.12,.19);
  }
  function deckStop(){
    // Capstan disengages, then the spring-loaded play key comes back up.
    transient(tapBuffer,.077,1280,.04,.16);
    transient(wipeBuffer,.088,295,.14,.16,.038);
    transient(tapBuffer,.056,2350,.035,.17,.095);
    counters.deckStops++;
  }
  function update(s){
    const now=ctx.currentTime,dt=clamp(now-lastTime,0,.1);lastTime=now;mix=driveSoundMix(s,now);
    const mechanical=mechanics.update(s,dt);
    if(mechanical.ting>0){
      const {ting,pan,frequency}=mechanical;
      transient(tapBuffer,.037*ting,frequency,.048,pan);
      note(frequency,.012*ting,.105,pan);
      note(frequency*1.46,.004*ting,.135,pan);
      counters.coolingTicks++;
    }
    if(mechanical.rattle>0){
      transient(tapBuffer,.024*mechanical.rattle,525,.044,.54);
      transient(tapBuffer,.014*mechanical.rattle,920,.038,.54,.021);
      counters.latchRattles++;
    }
    updatePass(mix.pass);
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
    if(s.jointHits?.length&&s.jointHits.at(-1).id!==lastJointId){
      lastJointId=s.jointHits.at(-1).id;
      joints??={front:jointBuffer(ctx,tapBuffer,91),rear:jointBuffer(ctx,tapBuffer,72)};
      for(const hit of s.jointHits){
        const source=ctx.createBufferSource(),level=gain(hit.strength*(hit.axle==='front'?.104:.084));
        source.buffer=joints[hit.axle];source.connect(level);level.connect(vehicle);
        source.onended=()=>{source.disconnect();level.disconnect();};
        source.start(now+hit.delay);counters.jointThumps++;
      }
    }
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
      else if(event.kind==='reply'){
        // D and A sit under Last Ferry's electric keys. The faint second
        // attack comes off the far quay, across the stereo field.
        const level=attenuation*(.25+.13*mix.open);
        note(73.42,level,1.5,pan,0,'triangle',exterior,.31);
        note(110,level*.74,1.35,pan,.045,'triangle',exterior,.25);
        note(146.3,level*.52,1.4,pan,.065,'sine',exterior,.23);
        note(110,level*.28,1.9,-pan,.37,'sine',exterior);
        counters.ferryReplies++;
      }
      else if(event.kind==='train'){for(let i=0;i<5;i++)transient(wipeBuffer,.06*attenuation,360,.18,pan,i*.28,exterior);}
      else if(event.kind==='truck'){transient(splashBuffer,.11*attenuation,450,.45,pan,0,exterior);}
      counters.exteriorEvents++;
    }
    initialized=true;
  }
  return {update,deckStop,horn,diagnostics:()=>({synthesized:true,recordedEngine:recordedEngine.diagnostics(),musicBusIsolated:true,layers:12,...mix,wiperPhase,events:{...counters}})};
}
