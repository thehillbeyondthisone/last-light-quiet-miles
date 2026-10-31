import test from 'node:test';
import assert from 'node:assert/strict';
import {updatePinch} from '../src/z31/xr.js';
import {motionBlurAmount} from '../src/z31/motionBlur.js';
import {createVibeSettings,ECHO_PRESETS} from '../src/z31/vibeSettings.js';
import {createEchoTimeline,echoOptions,projectEchoCue} from '../src/z31/echoTimeline.js';

test('pinches require an open hand, click once, tolerate jitter and rearm after tracking loss',()=>{
  const hand={armed:false,pinching:false};
  assert.equal(updatePinch(hand,.01),null);
  assert.equal(updatePinch(hand,.06),null);
  assert.equal(updatePinch(hand,.015),'start');
  for(const distance of [.018,.024,.027,.019])assert.equal(updatePinch(hand,distance),null);
  assert.equal(updatePinch(hand,NaN),'lost');
  assert.equal(hand.pinching,false);assert.equal(updatePinch(hand,.01),null);
  updatePinch(hand,.06);assert.equal(updatePinch(hand,.01),'start');
  assert.equal(updatePinch(hand,.04),'end');
});

test('speed blur stays zero at rest and in XR and cannot be poisoned by invalid inputs',()=>{
  assert.equal(motionBlurAmount(0,1),0);assert.equal(motionBlurAmount(12,1),0);
  assert.ok(motionBlurAmount(70,.5)>motionBlurAmount(30,.5));
  assert.equal(motionBlurAmount(100,.5),.5);
  assert.equal(motionBlurAmount(100,1,true,true),0);assert.equal(motionBlurAmount(100,1,false),0);
  assert.equal(motionBlurAmount(Infinity,1),0);assert.equal(motionBlurAmount(100,NaN),0);
});

test('echo presets apply together, edits become custom, and reset restores the balanced character',()=>{
  const settings=createVibeSettings({persist:false});settings.set('echoPreset','dream');
  for(const [key,value] of Object.entries(ECHO_PRESETS.dream))assert.equal(settings.values[key],value);
  assert.equal(settings.values.echoPreset,'dream');
  settings.set('echoLead',.9);assert.equal(settings.values.echoPreset,'custom');
  settings.set('echoLead',100);assert.equal(settings.values.echoLead,2.5);
  settings.reset();assert.equal(settings.values.echoPreset,'balanced');assert.equal(settings.values.echoLead,1.2);
});

test('manual-only echo tuning stops automatic cues and preserves the car origin at any reflection lead',()=>{
  const settings=createVibeSettings({persist:false});settings.set('echoAuto',false);settings.set('echoLead',2);
  const timeline=createEchoTimeline({projectPose:projectEchoCue,getOptions:()=>echoOptions(settings.values)});
  timeline.setEnabled(true);
  const state={x:0,z:0,speed:36,ignition:true,tape:true},levels={gate:1,energy:.8,spectrum:new Float32Array(16).fill(.8)};
  for(let i=0;i<60;i++)timeline.update(1/60,state,{},false,levels);
  assert.equal(timeline.diagnostics().totalPhrases,0);assert.equal(timeline.trigger(state),true);
  assert.equal(timeline.events[0].z,0);assert.equal(timeline.diagnostics().leadSeconds,2);
});
