import test from 'node:test';
import assert from 'node:assert/strict';
import {createWindshieldModel,windshieldAirflow,WINDSHIELD} from '../src/z31/windshieldModel.js';
import {createWindshieldDrops} from '../src/z31/windshieldDrops.js';

function run(model,state,seconds){for(let i=0;i<seconds*60;i++)model.update(state,1/60);return model;}
test('breath gathers on the lower driver side of a cold parked car and escapes through an open window',()=>{
  const model=createWindshieldModel();
  const state={parked:true,fog:.3,ambient:56,ignition:false,rain:false,wipers:1};
  const green=(col,row)=>model.pixels[4*(row*model.width+col)+1];
  run(model,state,6);
  assert.ok(green(25,7)>green(70,7)+20);
  const before=green(25,7);state.windowDriver=true;run(model,state,4);
  assert.ok(green(25,7)<before*.5);
});
test('wipers clear only their swept annuli, with residual film and gradual rewetting',()=>{
  const model=createWindshieldModel(),rain={rain:true,weatherIntensity:1,wipers:2};run(model,rain,3);
  // A point on the driver's blade arc versus the unswept far upper-right glass.
  const swept=model.sample(-.48,.03),outside=model.sample(.66,.24);
  assert.ok(swept.wetness<outside.wetness*.45,`swept ${swept.wetness}, outside ${outside.wetness}`);
  assert.ok(swept.trail>0,'a thin residual trail survives the blade');
  const after=run(model,{...rain,wipers:0},.8).sample(-.48,.03).wetness;
  const rewetted=run(model,{...rain,wipers:0},6).sample(-.48,.03).wetness;
  assert.ok(rewetted>after+.2,'cleared glass gradually gathers new water');
  assert.ok(Math.abs(model.angle-WINDSHIELD.parkAngle)<.001,'blades return to their real parked position');
});

test('shelter prevents new glass buildup while retaining existing water',()=>{
  const exposed=createWindshieldModel(),covered=createWindshieldModel();
  run(exposed,{rain:true,weatherIntensity:1},8);run(covered,{rain:true,weatherIntensity:1,roadCovered:true},8);
  assert.ok(covered.diagnostics().meanWetness<exposed.diagnostics().meanWetness-.15);
  assert.ok(covered.diagnostics().meanWetness>.1,'entering cover does not erase wet glass');
  const dry=createWindshieldModel();run(dry,{rain:false},1);assert.equal(dry.diagnostics().meanWetness,0,'a dry initial scene starts dry');
});

test('defrost grows from the demister outlets, leaving the upper pane fogged longer',()=>{
  const model=createWindshieldModel();run(model,{ignition:true,fan:3,defrost:true,fog:.7,rain:false},5);
  const lower=model.sample(0,-.24),upper=model.sample(0,.24);
  assert.ok(lower.clear>upper.clear+.15,'warm airflow reaches the bottom first');
  const before=upper.clear;run(model,{ignition:true,fan:3,defrost:true,fog:.7,rain:false},15);
  assert.ok(model.sample(0,.24).clear>before+.15,'the clear patch expands upward');
});

test('airflow rotates with the car, lifts beads at speed, and remains finite with partial states',()=>{
  assert.ok(windshieldAirflow({speed:90}).y>windshieldAirflow({speed:0}).y);
  const straight=windshieldAirflow({weatherWindX:5,weatherWindZ:0,heading:0});
  const turned=windshieldAirflow({weatherWindX:5,weatherWindZ:0,heading:Math.PI});
  assert.ok(straight.x>0&&turned.x<0);
  const model=createWindshieldModel();for(const state of [{},{speed:NaN,weatherWindX:Infinity},{wipers:2,fog:.5}])run(model,state,.3);
  assert.ok([...model.wetness,...model.clear,...model.trails].every(Number.isFinite));
  model.setQuality(true);run(model,{wipers:2},1);assert.equal(model.diagnostics().historyUpdateHz,5);assert.equal(model.diagnostics().renderPasses,0);
});

test('touching windshield beads coalesce without creating water volume',()=>{
  const water=createWindshieldDrops({count:2,random:()=>.5});
  const [a,b]=water.drops;a.r=.002;b.r=.001;a.visible=b.visible=1;
  const volume=a.r**3+b.r**3;
  water.update({rain:false},0,{wetnessAt:()=>1});
  assert.equal(water.diagnostics().merges,1);
  assert.ok(Math.abs(water.drops.reduce((v,drop)=>v+drop.r**3,0)-volume)<1e-14);
  assert.equal(water.drops.length,2,'coalescence reuses the bounded pool');
});

test('wiped beads collapse locally, while unswept beads retain water',()=>{
  const water=createWindshieldDrops({count:2,random:()=>.5});
  water.drops[0].x=-.4;water.drops[1].x=.4;
  for(const b of water.drops){b.r=.002;b.visible=1;}
  for(let i=0;i<30;i++)water.update({rain:false},1/30,{wetnessAt:x=>x<0?.02:.8});
  assert.ok(water.drops[0].r<.0003);
  assert.ok(water.drops[1].r>.0018);
  assert.equal(water.diagnostics().respawns,0,'rain off cannot spawn fresh beads');
});

test('large beads run under gravity and shelter suppresses new deposition',()=>{
  const exposed=createWindshieldDrops({count:1,random:()=>.5}),covered=createWindshieldDrops({count:1,random:()=>.5});
  exposed.drops[0].r=covered.drops[0].r=.003;
  const start=exposed.drops[0].y;
  for(let i=0;i<60;i++){
    exposed.update({rain:true},1/60,{wetnessAt:()=>.8});
    covered.update({rain:true,roadCovered:true},1/60,{wetnessAt:()=>.8});
  }
  assert.ok(exposed.drops[0].y<start-.005,'unpinned water runs down parked glass');
  assert.ok(exposed.drops[0].r>covered.drops[0].r);
  assert.equal(covered.diagnostics().rainExposure,.025);
  exposed.update({speed:Infinity,weatherWindX:NaN},NaN,{wetnessAt:()=>.8});
  assert.ok(Object.values(exposed.drops[0]).every(Number.isFinite));
});
