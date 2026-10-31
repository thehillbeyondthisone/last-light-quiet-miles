import test from 'node:test';
import assert from 'node:assert/strict';
import {createState} from '../src/z31/state.js';
import {advanceDrive} from '../src/z31/driveStep.js';
import {createJourneyLayout,createJourneyMap} from '../src/z31/journeyLayout.js';
import {createJourneyGuide} from '../src/z31/journeyGuide.js';

const driving=()=>Object.assign(createState(),{ignition:true,parked:false,gear:'D',cruise:true,speed:72,targetSpeed:72});
for(const hz of [4,8,10,12,15,20,30,60,90])test(`72 km/h travels 200 metres in ten seconds at ${hz} fps`,()=>{
  const state=driving();for(let i=0;i<hz*10;i++)advanceDrive(state,1/hz);
  assert.ok(Math.abs(state.travel-200)<1e-7);assert.ok(Math.abs(state.z+200)<1e-7);
});
test('slow frames refresh guidance and collision within each 50 ms step',()=>{
  const state=driving(),steps=[],guide={update(s,dt){steps.push(dt);return{steer:0,speedLimit:72};}};
  const world={footprintFree:(x,z)=>z>-.8};
  advanceDrive(state,.1,{},world,guide);
  assert.equal(steps.length,2);assert.ok(steps.every(dt=>dt<=.05));
  assert.equal(state.speed,0);assert.equal(state.cruise,false);assert.equal(state.z,0);
  const before=state.travel;advanceDrive(state,NaN);assert.equal(state.travel,before);
  const resumed=driving();advanceDrive(resumed,60);assert.ok(resumed.travel<=5.000001,'suspended time is bounded');
});
test('15 fps route guidance completes the expressway without slowing simulation time or contacts',()=>{
  const layout=createJourneyLayout(),map=createJourneyMap(layout),guide=createJourneyGuide({map}),state=driving();
  Object.assign(state,{x:.5,speed:0,targetSpeed:75});
  for(let i=0;i<15*600&&guide.diagnostics().laps<1;i++){
    advanceDrive(state,1/15,{},map,guide);
    assert.equal(state.contacts||0,0);
  }
  assert.equal(guide.diagnostics().laps,1);assert.ok(state.travel>layout.routes.highway.length-8);
});
