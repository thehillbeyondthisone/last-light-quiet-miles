import test from 'node:test';
import assert from 'node:assert/strict';
import {createEchoTimeline,ECHO_CAPACITY,ECHO_LIFE,ECHO_LEAD} from '../src/z31/echoTimeline.js';

const pose={x:3,z:-12,heading:.3,steer:.7,source:'tape',tapeIndex:0};
function advance(t,seconds,music={}) {for(let i=0;i<Math.ceil(seconds*60);i++)t.update(1/60,pose,music);}

test('Echo City is optional, captures a route pose, and bounds its phrase history',()=>{
  const t=createEchoTimeline();assert.equal(t.trigger(pose),false);
  t.setEnabled(true);assert.equal(t.trigger(pose),true);
  assert.deepEqual(t.events[0],{x:3,z:-12,born:0,strength:1,bend:.7,heading:.3});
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
