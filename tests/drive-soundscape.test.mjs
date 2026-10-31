import test from 'node:test';
import assert from 'node:assert/strict';
import {driveSoundMix,createDriveSoundscape} from '../src/z31/driveSoundscape.js';
import {lowpassNoiseBuffer} from '../src/z31/audioFilters.js';

test('shelter changes rain and tunnel acoustics while preserving wet-road tire sound',()=>{
  const street=driveSoundMix({speed:55,rain:true,weatherIntensity:.8,roadWetness:.9});
  const tunnel=driveSoundMix({speed:55,rain:true,weatherIntensity:.8,roadWetness:.9,roadCovered:true});
  assert.ok(tunnel.glassRain<street.glassRain*.05);
  assert.ok(tunnel.roofRain<street.roofRain*.05);
  assert.ok(tunnel.exteriorRain<street.exteriorRain*.05);
  assert.ok(tunnel.reverb>street.reverb*20);
  assert.equal(tunnel.tire,street.tire);
});

test('opening the driver window exposes wind and exterior detail on the correct side',()=>{
  const closed=driveSoundMix({speed:65,roadZone:'Coast road'});
  const open=driveSoundMix({speed:65,roadZone:'Coast road',windowDriver:true});
  assert.ok(open.wind>closed.wind);
  assert.ok(open.exteriorCutoff>closed.exteriorCutoff);
  assert.ok(open.ambience>closed.ambience);
  assert.ok(open.pan<0);
  assert.ok(driveSoundMix({window:true}).pan>0);
  assert.equal(driveSoundMix({window:true,windowDriver:true}).pan,0);
});

test('engine responds to load and ignition independently of road and weather',()=>{
  const idle=driveSoundMix({ignition:true,rpm:780,throttle:0});
  const load=driveSoundMix({ignition:true,rpm:2600,throttle:.8,speed:60});
  const off=driveSoundMix({ignition:false,rpm:2600,speed:60,rain:false,roadWetness:0});
  assert.ok(load.engine>idle.engine);
  assert.ok(load.firingHz>idle.firingHz);
  assert.ok(load.intake>idle.intake);
  assert.equal(off.engine,0);assert.equal(off.intake,0);assert.equal(off.glassRain,0);
  assert.ok(off.tire>0);
  assert.ok(driveSoundMix({speed:60,roadWetness:1}).tire>off.tire);
  assert.ok(driveSoundMix({ignition:true,speed:60,gear:'R'}).transmission>0);
});

test('missing, extreme or nonfinite optional weather inputs remain bounded',()=>{
  for(const s of [{},{speed:NaN,rpm:Infinity,weatherIntensity:NaN},{speed:-500,weatherIntensity:3,weatherGust:9,roadWetness:-4,throttle:-1}]){
    const mix=driveSoundMix(s);
    for(const [key,value]of Object.entries(mix))if(typeof value==='number')assert.ok(Number.isFinite(value),key);
    for(const key of ['speed','load','open','rain','wet'])assert.ok(mix[key]>=0&&mix[key]<=1,key);
  }
});

function audioContext(){
  const nodes=[];
  function param(value=0){return{value,setTargetAtTime(v){assert.ok(Number.isFinite(v));this.value=v;},setValueAtTime(v){assert.ok(Number.isFinite(v));this.value=v;},linearRampToValueAtTime(v){assert.ok(Number.isFinite(v));this.value=v;},exponentialRampToValueAtTime(v){assert.ok(v>0&&Number.isFinite(v));this.value=v;}};}
  function node(){const value={gain:param(),frequency:param(),Q:param(),pan:param(),connections:[],connect(to){this.connections.push(to);},disconnect(){this.connections=[];},start(){},stop(){}};nodes.push(value);return value;}
  return{currentTime:0,sampleRate:8000,nodes,createGain:node,createBiquadFilter:node,createStereoPanner:node,createBufferSource:node,createOscillator:node,createConvolver:node,
    createBuffer(channels,length,sampleRate){const data=Array.from({length:channels},()=>new Float32Array(length));return{numberOfChannels:channels,length,sampleRate,getChannelData:i=>data[i]};}};
}

test('the fixed sea layer uses a prefiltered loop instead of a live 420 Hz biquad',()=>{
  const ctx=audioContext(),makeFilter=ctx.createBiquadFilter,filters=[];
  ctx.createBiquadFilter=()=>{const node=makeFilter();filters.push(node);return node;};
  createDriveSoundscape(ctx,ctx.createGain());
  assert.ok(!filters.some(node=>node.type==='lowpass'&&node.frequency.value===420));
});

test('prefiltered sea audio stays bounded, periodic and low-frequency at desktop sample rates',()=>{
  for(const sampleRate of [8000,44100,48000,96000]){
    const length=sampleRate,channels=[new Float32Array(length),new Float32Array(length)];
    for(let i=0;i<length;i++){channels[0][i]=Math.sin(2*Math.PI*100*i/sampleRate);channels[1][i]=Math.sin(2*Math.PI*3000*i/sampleRate);}
    const buffer={sampleRate,numberOfChannels:2,getChannelData:i=>channels[i]};
    assert.equal(lowpassNoiseBuffer(buffer,420),buffer);
    const rms=data=>Math.sqrt(data.reduce((sum,value)=>sum+value*value,0)/data.length);
    assert.ok(channels.every(data=>data.every(value=>Number.isFinite(value)&&Math.abs(value)<=1)));
    assert.ok(rms(channels[0])>.6,'low sea rumble must be retained');
    assert.ok(rms(channels[1])<.05,'high-frequency hiss must be attenuated');
    for(const data of channels)assert.ok(Math.abs(data[0]-data.at(-1))<.09,'the periodic boundary must stay smooth');
  }
});

test('physical sounds trigger once on changes; teleports do not replay traversed puddles',()=>{
  const ctx=audioContext(),master=ctx.createGain(),sound=createDriveSoundscape(ctx,master);
  const s={ignition:true,rain:false,roadWetness:1,speed:55,travel:0,gear:'D',wipers:0};
  sound.update(s);assert.equal(sound.diagnostics().events.switches,0);
  s.wipers=2;ctx.currentTime=.05;sound.update(s);sound.update(s);
  assert.equal(sound.diagnostics().events.switches,1);
  for(let i=0;i<25;i++){ctx.currentTime+=.05;sound.update(s);}
  assert.ok(sound.diagnostics().events.wiperSwishes>0);
  const prior=sound.diagnostics().events.puddles;s.travel=3000;ctx.currentTime+=.05;sound.update(s);
  assert.equal(sound.diagnostics().events.puddles,prior);
  let triggered=false;
  for(let travel=3001;travel<3300;travel++){s.travel=travel;ctx.currentTime+=.05;sound.update(s);if(sound.diagnostics().events.puddles>prior){triggered=true;break;}}
  assert.equal(triggered,true);
  s.ambientEvent={id:'harbor-ship-1',kind:'ship',pan:.5,distance:80};sound.update(s);sound.update(s);
  assert.equal(sound.diagnostics().events.exteriorEvents,1);
  s.ambientEvent={id:'train-1',kind:'train',pan:-.5,distance:80};sound.update(s);
  s.ambientEvent={id:'harbor-ship-1',kind:'ship',pan:.5,distance:80};sound.update(s);
  assert.equal(sound.diagnostics().events.exteriorEvents,2,'the nearest actor changing must not replay the same ship horn');
  assert.equal(sound.diagnostics().musicBusIsolated,true);
});

test('audible wiper reversal follows the windshield clock even when audio starts later',()=>{
  const ctx=audioContext(),sound=createDriveSoundscape(ctx,ctx.createGain());
  const s={ignition:true,rain:true,wipers:1,wiperPhase:7.6};
  sound.update(s);assert.equal(sound.diagnostics().events.wiperSwishes,0);
  ctx.currentTime=.05;s.wiperPhase=7.9;sound.update(s);
  assert.equal(sound.diagnostics().events.wiperSwishes,1);
  assert.equal(sound.diagnostics().wiperPhase,7.9);
  s.wipers=0;ctx.currentTime+=1;sound.update(s);
  assert.equal(sound.diagnostics().wiperPhase,7.9);
  assert.equal(sound.diagnostics().events.wiperSwishes,1);
});
