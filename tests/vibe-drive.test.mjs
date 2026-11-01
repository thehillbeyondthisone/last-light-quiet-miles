import test from 'node:test';
import assert from 'node:assert/strict';
import {createState, action, tick, GEAR_TOP} from '../src/z31/state.js';
import {createVibeDrive, VIBE_PEDAL_DEADZONE} from '../src/z31/vibeDrive.js';

const song = (overrides = {}) => ({status:'ready', bpm:120, confidence:.8, time:12, duration:180, playing:true, beat:.9, energy:.8, trackId:1, ...overrides});
function driving() { const s=createState(); Object.assign(s,{ignition:true,parked:false,gear:'D',cruise:true,speed:45,targetSpeed:55}); return s; }
function step(v,s,input={},frame=song(),world=null,dt=1/60) { v.update(s,dt,input,frame);tick(s,dt,input,world);v.afterTick(s); }

test('beat visuals and tempo cruise are independently opt-in',()=>{
  const s=driving(),v=createVibeDrive();v.update(s,1/60,{},song());
  assert.equal(v.diagnostics().beat,0);assert.equal(v.diagnostics().active,false);assert.equal(s.targetSpeed,55);
  v.setBeatVisuals(true);v.update(s,1/60,{},song());assert.equal(v.diagnostics().beat,.9);assert.equal(s.targetSpeed,55);
  v.setTempoCruise(true,s);v.update(s,1/60,{},song());assert.equal(v.diagnostics().active,true);
  v.setBeatVisuals(false);assert.equal(v.diagnostics().beat,0);assert.equal(v.diagnostics().tempoCruise,true);
});
test('arming parked neither starts the engine nor selects a gear or cruise',()=>{
  const s=createState(),v=createVibeDrive();v.setTempoCruise(true,s);step(v,s,{},song());
  assert.equal(s.ignition,false);assert.equal(s.gear,'P');assert.equal(s.parked,true);assert.equal(s.cruise,false);assert.equal(s.speed,0);
  assert.equal(v.diagnostics().tempoCruise,true);assert.equal(v.diagnostics().status,'waiting-for-drive');
  action(s,'ignition');v.manualControl('ignition',s);action(s,'cruise');v.manualControl('cruise',s);step(v,s);
  assert.equal(v.diagnostics().active,true);assert.ok(s.speed>0);
});
test('manual driving waits for an existing cruise command before taking speed control',()=>{
  const s=driving(),v=createVibeDrive();s.cruise=false;v.setTempoCruise(true,s);step(v,s);
  assert.equal(v.diagnostics().status,'waiting-for-cruise');assert.equal(s.cruise,false);assert.equal(s.targetSpeed,55);
  action(s,'cruise');v.manualControl('cruise',s);step(v,s);assert.equal(v.diagnostics().active,true);
});
for(const pedal of [-1,1,.05]) test(`pedal ${pedal} cancels in the same frame and release never restarts tempo cruise`,()=>{
  const s=driving(),v=createVibeDrive();v.setTempoCruise(true,s);step(v,s);
  v.update(s,1/60,{throttle:pedal},song());assert.equal(s.cruise,false);assert.equal(v.diagnostics().tempoCruise,false);assert.equal(v.diagnostics().status,'pedal-override');
  tick(s,1/60,{throttle:pedal});v.afterTick(s);
  for(let i=0;i<120;i++)step(v,s);
  assert.equal(s.cruise,false);assert.equal(v.diagnostics().active,false);assert.equal(s.targetSpeed,55);
});
test('tiny input still respects the ordinary cruise cancellation in tick',()=>{
  const s=driving(),v=createVibeDrive();v.setTempoCruise(true,s);step(v,s);
  step(v,s,{throttle:VIBE_PEDAL_DEADZONE/2});assert.equal(s.cruise,false);assert.equal(v.diagnostics().tempoCruise,false);
  step(v,s);assert.equal(s.cruise,false);
});
test('turning tempo cruise off restores the ordinary target and its engaged state',()=>{
  const s=driving(),v=createVibeDrive();s.targetSpeed=48;v.setTempoCruise(true,s);
  for(let i=0;i<600;i++)step(v,s,{},song({bpm:170,energy:1,time:i/60}));
  assert.ok(s.targetSpeed>48);v.setTempoCruise(false,s);assert.equal(s.targetSpeed,48);assert.equal(s.cruise,true);
  step(v,s);assert.equal(s.targetSpeed,48);assert.equal(v.diagnostics().status,'off');
});
test('tempo speed changes only across phrases, smooths targets and obeys bounds',()=>{
  const s=driving(),v=createVibeDrive();s.targetSpeed=45;v.setTempoCruise(true,s);v.update(s,1/60,{},song({bpm:120,energy:0,time:1}));
  const initial=v.diagnostics().desiredSpeed;let prior=s.targetSpeed;
  for(let i=0;i<600;i++){
    step(v,s,{},song({bpm:120,energy:i%2,time:1+i/60}));
    assert.equal(v.diagnostics().desiredSpeed,initial,'individual beats must not change the speed target');
    assert.ok(Math.abs(s.targetSpeed-prior)<=2.5/60+1e-8);assert.ok(s.targetSpeed>=30&&s.targetSpeed<=90&&s.targetSpeed<=GEAR_TOP[s.gear]);prior=s.targetSpeed;
  }
  step(v,s,{},song({bpm:120,energy:1,time:17}));assert.ok(v.diagnostics().desiredSpeed>initial);
  const g=driving(),w=createVibeDrive();g.targetSpeed=95;w.setTempoCruise(true,g);w.update(g,1/60,{},song({bpm:240,energy:1}));assert.ok(g.targetSpeed<=90);
});
test('lower gears and neutral never receive tempo control or an automatic shift',()=>{
  for(const gear of ['1','2','N','R']){
    const s=driving(),v=createVibeDrive();s.gear=gear;v.setTempoCruise(true,s);v.update(s,1/60,{},song());
    assert.equal(v.diagnostics().active,false);assert.equal(s.gear,gear);assert.equal(s.targetSpeed,55);
  }
});

test('faster songs receive a stronger phrase pace while the vehicle limit remains authoritative',()=>{
  const desired=bpm=>{const s=driving(),v=createVibeDrive();v.setTempoCruise(true,s);
    v.update(s,1/60,{},song({bpm,energy:.8}));return v.diagnostics().desiredSpeed;};
  assert.ok(desired(170)>desired(80)+35);
  assert.ok(desired(240)<=90);
});
test('new phrases, seeks and repeat use current musical energy while keeping speed changes smooth',()=>{
  const s=driving(),v=createVibeDrive();v.setTempoCruise(true,s);
  for(let i=0;i<120;i++)step(v,s,{},song({bpm:120,energy:0,time:2+i/60}));
  const quiet=v.diagnostics().desiredSpeed,prior=s.targetSpeed;
  step(v,s,{},song({bpm:120,energy:1,time:17}));
  assert.equal(v.diagnostics().desiredSpeed,quiet+10,'new section follows its current energy');
  assert.ok(Math.abs(s.targetSpeed-prior)<=2.5/60+1e-8,'phrase changes still ease the cruise target');
  step(v,s,{},song({bpm:120,energy:0,time:81}));assert.equal(v.diagnostics().desiredSpeed,quiet,'forward seek uses the destination energy');
  step(v,s,{},song({bpm:120,energy:1,time:.225}));assert.equal(v.diagnostics().desiredSpeed,quiet+10,'loop/rewind uses the repeated section energy');
  step(v,s,{},song({bpm:120,energy:0,time:6}));assert.equal(v.diagnostics().desiredSpeed,quiet,'seek within the same phrase refreshes its energy');
  step(v,s,{},song({bpm:120,energy:1,time:.225}));assert.equal(v.diagnostics().desiredSpeed,quiet+10,'a short track loop within one phrase refreshes its energy');
});
test('collision stops tempo ownership and it stays cancelled after the road clears',()=>{
  const s=driving(),v=createVibeDrive();v.setTempoCruise(true,s);step(v,s,{},song(),{footprintFree:()=>false});
  assert.equal(s.speed,0);assert.equal(s.cruise,false);assert.equal(v.diagnostics().tempoCruise,false);assert.equal(v.diagnostics().status,'collision');
  for(let i=0;i<60;i++)step(v,s);assert.equal(s.speed,0);assert.equal(s.cruise,false);assert.equal(s.targetSpeed,55);
});
test('pausing suspends analysis control, and source/track replacement require a fresh opt-in',()=>{
  const s=driving(),v=createVibeDrive();v.setTempoCruise(true,s);step(v,s);
  step(v,s,{},song({playing:false}));assert.equal(v.diagnostics().status,'paused');assert.equal(v.diagnostics().active,false);assert.equal(v.diagnostics().tempoCruise,true);assert.equal(s.targetSpeed,55);
  step(v,s);assert.equal(v.diagnostics().active,true);
  step(v,s,{},song({trackId:2}));assert.equal(v.diagnostics().tempoCruise,false);assert.equal(v.diagnostics().status,'source-changed');assert.equal(s.targetSpeed,55);
  v.setTempoCruise(true,s);step(v,s,{},song({trackId:2}));s.source='radio';step(v,s,{},song({trackId:2,playing:false}));assert.equal(v.diagnostics().tempoCruise,false);
});
test('low confidence and missing music cannot produce tempo acceleration',()=>{
  for(const f of [song({confidence:.1}),song({bpm:0}),song({status:'analyzing'}),song({status:'unavailable'}),song({playing:false})]){
    const s=driving(),v=createVibeDrive();s.cruise=false;v.setTempoCruise(true,s);step(v,s,{},f);
    assert.equal(v.diagnostics().active,false);assert.equal(s.cruise,false);assert.equal(s.targetSpeed,55);assert.ok(s.speed<45);
  }
});
test('manual cancel, park, ignition and a successful shift disarm tempo cruise',()=>{
  for(const id of ['cruiseCancel','cruise','park','ignition','gearN','gear2']){
    const s=driving(),v=createVibeDrive();v.setTempoCruise(true,s);step(v,s);action(s,id);v.manualControl(id,s);step(v,s);
    assert.equal(v.diagnostics().tempoCruise,false,id);assert.equal(v.diagnostics().active,false,id);assert.equal(s.targetSpeed,55,id);
  }
});
test('manual cruise adjustments take ownership from tempo without restoring its old target',()=>{
  for(const id of ['cruiseUp','cruiseDown']){
    const s=driving(),v=createVibeDrive();v.setTempoCruise(true,s);step(v,s);
    action(s,id);const selected=s.targetSpeed;v.manualControl(id,s);step(v,s);
    assert.equal(v.diagnostics().tempoCruise,false);assert.equal(s.targetSpeed,selected);assert.equal(s.cruise,true);
  }
});
test('successful manual SET preserves the selected speed, refused controls do not disarm',()=>{
  const s=driving(),v=createVibeDrive();v.setTempoCruise(true,s);step(v,s);s.speed=48;action(s,'cruiseSet');v.manualControl('cruiseSet',s);
  assert.equal(v.diagnostics().tempoCruise,false);assert.equal(s.targetSpeed,48);assert.equal(s.cruise,true);
  v.setTempoCruise(true,s);step(v,s);s.speed=20;action(s,'cruiseSet');v.manualControl('cruiseSet',s);assert.equal(v.diagnostics().tempoCruise,true);
  action(s,'gearR');v.manualControl('gearR',s);assert.equal(s.gear,'D');assert.equal(v.diagnostics().tempoCruise,true);
});

test('NSANE follows its authored passage pace while retaining every ordinary cruise override',()=>{
  const s=driving(),v=createVibeDrive();
  s.songDrive={active:true,profile:'nsane-redux',targetSpeed:94};
  const f=song({trackId:0,bpm:94.9,confidence:0,status:'analyzing'});
  v.setTempoCruise(true,s);let previous=s.targetSpeed;
  for(let i=0;i<45*60;i++){
    step(v,s,{}, {...f,time:i/60});
    assert.ok(Math.abs(s.targetSpeed-previous)<=2.5/60+1e-8,'Authored pace must accelerate gradually');
    assert.ok(s.targetSpeed<=GEAR_TOP.D);previous=s.targetSpeed;
  }
  assert.ok(s.targetSpeed>90,'A half-time banger must not be reduced to the generic 30–65 km/h tempo map');
  assert.equal(v.diagnostics().authoredProfile,'nsane-redux');
  v.update(s,1/60,{throttle:-.5},f);
  assert.equal(s.cruise,false);assert.equal(v.diagnostics().tempoCruise,false);assert.equal(s.targetSpeed,55);
  for(let i=0;i<60;i++)step(v,s,{},f);
  assert.equal(v.diagnostics().active,false,'The authored sheet cannot rearm itself after a pedal override');
});

test('an unrelated cassette cannot inherit the NSANE speed range from stale treatment state',()=>{
  const s=driving(),v=createVibeDrive();s.songDrive={active:true,profile:'nsane-redux',targetSpeed:94};
  v.setTempoCruise(true,s);
  for(let i=0;i<600;i++)step(v,s,{},song({trackId:1,bpm:95,time:i/60}));
  assert.ok(s.targetSpeed<=65);assert.equal(v.diagnostics().authoredProfile,null);
});
