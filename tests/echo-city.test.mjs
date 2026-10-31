import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createEchoTimeline,echoOptions,projectEchoCue,ECHO_CAPACITY,ECHO_LIFE,ECHO_LEAD} from '../src/z31/echoTimeline.js';
import {createEchoCity} from '../src/z31/echoCity.js';

const pose={x:3,z:-12,heading:.3,steer:.7,source:'tape',tapeIndex:0};
function advance(t,seconds,music={}) {for(let i=0;i<Math.ceil(seconds*60);i++)t.update(1/60,pose,music);}

test('Echo City is optional, captures a route pose, and bounds its phrase history',()=>{
  const t=createEchoTimeline();assert.equal(t.trigger(pose),false);
  t.setEnabled(true);assert.equal(t.trigger(pose),true);
  assert.deepEqual(t.events[0],{x:3,y:.7,z:-12,born:0,strength:1,bend:.7,heading:.3});
  assert.equal(t.trigger(pose),false,'repeat keys cannot stack flashes');
  for(let i=0;i<20;i++){advance(t,.8);t.trigger({...pose,x:i});}
  assert.equal(t.events.length,ECHO_CAPACITY);assert.ok(t.diagnostics().activePhrases<=ECHO_CAPACITY);
  advance(t,ECHO_LIFE+.1);assert.equal(t.diagnostics().activePhrases,0);
});

test('pause freezes echo history, and disabling clears it before immediate reactivation',()=>{
  const t=createEchoTimeline();t.setEnabled(true);t.trigger(pose);
  for(let i=0;i<100;i++)t.update(.1,pose,{},true);
  assert.equal(t.time,0);assert.equal(t.diagnostics().activePhrases,1);
  t.setEnabled(false);assert.equal(t.diagnostics().activePhrases,0);
  t.setEnabled(true);assert.equal(t.trigger(pose),true);assert.equal(t.diagnostics().leadSeconds,ECHO_LEAD);
});

test('audible tape phrases trigger once per eight beats; seeks and source swaps clear old light',()=>{
  const t=createEchoTimeline();t.setEnabled(true);
  const music={playing:true,status:'ready',bpm:120,confidence:.9,energy:.5,trackId:1,time:0};
  for(let frame=0;frame<300;frame++){music.time=frame/60;t.update(1/60,pose,music);}
  assert.equal(t.diagnostics().totalPhrases,2);
  music.time=25;t.update(1/60,pose,music);
  assert.equal(t.diagnostics().activePhrases,1,'seek discards phrases from the old music position');
  t.update(1/60,{...pose,source:'radio'},{...music,playing:false});
  assert.equal(t.diagnostics().activePhrases,0);
});

test('silence and uncertain tempo never invent musical cues; manual echoes still work',()=>{
  const t=createEchoTimeline();t.setEnabled(true);
  for(const music of [{playing:false},{playing:true,status:'analyzing'},
    {playing:true,status:'ready',bpm:120,confidence:.1,time:1}])advance(t,1,music);
  assert.equal(t.diagnostics().totalPhrases,0);assert.equal(t.trigger(pose),true);
});

test('parked and moving pulses originate at the car, including elevated roads',()=>{
  const parked=projectEchoCue({x:3,z:-12,heading:0,speed:0});
  assert.equal(parked.x,3);assert.equal(parked.z,-12);
  const moving=projectEchoCue({x:3,z:-12,heading:Math.PI/2,speed:54,roadHeight:12});
  assert.equal(moving.x,3);assert.equal(moving.y,12.7);
  assert.ok(Math.abs(moving.z+12)<1e-8);
  const invalid=projectEchoCue({x:NaN,z:Infinity,heading:NaN,speed:Infinity});
  assert.equal(invalid.x,0);assert.equal(invalid.z,0);
});

test('real spectral and energy changes send radio echoes without a BPM grid',()=>{
  const t=createEchoTimeline();t.setEnabled(true);
  const state={...pose,source:'radio',ignition:true,volume:.5};
  const levels={gate:1,energy:.3,bass:.4,mid:.3,high:.2,spectrum:new Float32Array(16).fill(.2),beatAge:10};
  t.update(1/60,state,{},false,levels);
  assert.equal(t.diagnostics().totalPhrases,1);
  for(let i=0;i<360;i++)t.update(1/60,state,{},false,levels);
  assert.equal(t.diagnostics().totalPhrases,1,'a sustained sound cannot invent periodic pulses');
  levels.spectrum.fill(.8,8);t.update(1/60,state,{},false,levels);
  assert.equal(t.diagnostics().totalPhrases,2,'a timbre change sends a phrase without a new beat');
  assert.match(t.diagnostics().source,/spectrum, energy and onsets/);
});

test('audio silence, mute and pause do not generate spectral cues',()=>{
  for(const state of [{...pose,muted:true},{...pose,volume:0},{...pose,ignition:false}]){
    const t=createEchoTimeline();t.setEnabled(true);
    for(let i=0;i<90;i++)t.update(1/60,state,{},false,{gate:1,energy:.8,spectrum:new Float32Array(16).fill(i%2)});
    assert.equal(t.diagnostics().totalPhrases,0);
  }
  const t=createEchoTimeline();t.setEnabled(true);
  t.update(.1,pose,{},true,{gate:1,energy:.8,spectrum:new Float32Array(16).fill(1)});
  assert.equal(t.time,0);assert.equal(t.diagnostics().totalPhrases,0);
  t.update(.1,pose,{},false,{gate:1,energy:0,spectrum:new Float32Array(16)});
  assert.equal(t.diagnostics().totalPhrases,0);
});

test('phrase strength follows music energy instead of a constant tempo flash',()=>{
  function strength(energy){
    const t=createEchoTimeline();t.setEnabled(true);
    t.update(.1,pose,{bpm:120},false,{gate:1,energy,spectrum:new Float32Array(16).fill(energy)});
    return t.events[0].strength;
  }
  assert.ok(strength(.85)>strength(.08)*1.5);
});

test('source replacement clears musical history before the next analyser frame',()=>{
  const t=createEchoTimeline();t.setEnabled(true);
  const state={...pose,source:'radio',band:'FM',FM:92.1,ignition:true,volume:.5};
  t.update(.1,state,{},false,{gate:1,energy:.7,spectrum:new Float32Array(16).fill(.6)});
  assert.equal(t.diagnostics().activePhrases,1);
  t.update(.1,{...state,FM:95.5},{},false,{gate:1,energy:0,spectrum:new Float32Array(16)});
  assert.equal(t.diagnostics().activePhrases,0);
});

test('master intensity gates music, while window weave and traveling pulse intensities work independently',()=>{
  const city=new THREE.Group(),settings={values:{intensity:0,echoIntensity:.3}};
  const echo=createEchoCity({road:{city},settings});echo.setEnabled(true);
  const levels={gate:1,energy:.8,bass:.7,mid:.6,high:.5,spectrum:new Float32Array(16).fill(.8)};
  echo.update(pose,.1,{},false,levels);
  assert.equal(echo.diagnostics().totalPhrases,0);assert.equal(echo.diagnostics().musicReactive,false);assert.equal(echo.diagnostics().liveGain,0);
  assert.equal(echo.trigger(pose),true,'manual Send is independent of the music-reactive master');
  settings.values.intensity=1.5;settings.values.echoIntensity=0;
  for(let i=0;i<360;i++)echo.update(pose,1/60,{},false,levels);
  assert.equal(echo.diagnostics().totalPhrases,1);assert.equal(echo.diagnostics().musicReactive,false);
  echo.update(pose,.1,{},false,{...levels,beatAge:0,accent:.8});
  assert.equal(echo.diagnostics().totalPhrases,2,'a musical onset sends a wave even with window weave at zero');
  assert.ok(echo.pulse.packets.some(packet=>packet.value.w>0),'music strength reaches the shared GPU wave packets');
  settings.values.echoIntensity=.3;echo.update(pose,.1,{},false,levels);
  assert.equal(echo.diagnostics().liveGain,.3);assert.equal(echo.diagnostics().musicReactive,true);assert.equal(echo.diagnostics().totalPhrases,2);
  settings.values.echoPulseIntensity=0;
  for(let i=0;i<360;i++)echo.update(pose,1/60,{},false,levels);
  echo.update(pose,.1,{},false,{...levels,beatAge:0,accent:.8});
  assert.equal(echo.diagnostics().totalPhrases,2);assert.equal(echo.diagnostics().musicReactive,true);
  assert.equal(echo.trigger(pose),true,'zero music pulse intensity preserves manual Send');
  echo.dispose();
});

test('music pulse threshold rejects quiet audio and responds to louder tape, synth and radio without restarting',()=>{
  for(const state of [{...pose,tape:true},{...pose,tapeIndex:1,tape:true},{...pose,source:'radio'}]){
    const values={echoThreshold:.6},t=createEchoTimeline({getOptions:()=>echoOptions(values)});t.setEnabled(true);
    const levels={gate:1,energy:.4,spectrum:new Float32Array(16).fill(.4)};
    t.update(.1,state,{},false,levels);assert.equal(t.diagnostics().totalPhrases,0);
    levels.energy=.8;levels.spectrum.fill(.8);
    t.update(.1,state,{},false,levels);assert.equal(t.diagnostics().totalPhrases,1);
    for(let i=0;i<360;i++)t.update(1/60,state,{},false,levels);
    assert.equal(t.diagnostics().totalPhrases,1,'steady audio does not generate recurring pulses');
    values.echoThreshold=1;
    t.update(.1,state,{},false,{...levels,beatAge:0,accent:1});
    assert.equal(t.diagnostics().totalPhrases,1,'threshold also gates strong onsets');
    values.echoThreshold=.2;
    t.update(.1,state,{},false,levels);assert.equal(t.diagnostics().totalPhrases,2);
  }
  const t=createEchoTimeline({getOptions:()=>echoOptions({echoThreshold:0})});t.setEnabled(true);
  t.update(.1,pose,{},false,{gate:1,energy:0,spectrum:new Float32Array(16)});
  assert.equal(t.diagnostics().totalPhrases,0,'zero threshold never invents a pulse from silence');
});

test('music pulse intensity scales wave strength, and disabling automatic pulses preserves manual strength',()=>{
  const levels={gate:1,energy:.7,spectrum:new Float32Array(16).fill(.7)};
  const strength=intensity=>{
    const t=createEchoTimeline({getOptions:()=>echoOptions({echoPulseIntensity:intensity})});t.setEnabled(true);
    t.update(.1,pose,{},false,levels);return t.events[0].strength;
  };
  assert.equal(strength(0),0);assert.equal(strength(.25),strength(1)*.25);assert.equal(strength(2),strength(1)*2);
  for(const values of [{echoAuto:false},{echoPulseIntensity:0},{echoThreshold:1}]){
    const t=createEchoTimeline({getOptions:()=>echoOptions(values)});t.setEnabled(true);
    for(let i=0;i<360;i++)t.update(1/60,pose,{},false,levels);
    assert.equal(t.diagnostics().totalPhrases,0);
    assert.equal(t.trigger(pose),true);assert.equal(t.events[0].strength,1);
  }
});

test('analysed music fallback respects pulse intensity, threshold and transport gates',()=>{
  const music={playing:true,status:'ready',bpm:120,confidence:.9,energy:.7,trackId:1,time:0};
  const strength=values=>{
    const t=createEchoTimeline({getOptions:()=>echoOptions(values)});t.setEnabled(true);
    t.update(.1,pose,music);return t.events[0].strength;
  };
  assert.equal(strength({echoPulseIntensity:.5}),strength({})*.5);
  for(const values of [{echoPulseIntensity:0},{echoThreshold:.8},{echoAuto:false}])assert.equal(strength(values),0);
  for(const state of [{...pose,muted:true},{...pose,volume:0},{...pose,ignition:false},{...pose,tape:false}]){
    const t=createEchoTimeline();t.setEnabled(true);t.update(.1,state,music);
    assert.equal(t.diagnostics().totalPhrases,0);
  }
});
