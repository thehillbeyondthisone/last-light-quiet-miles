import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {collectMistSources,createLightMist} from '../src/z31/lightMist.js';
import {createJourneyLayout,createJourneyMap} from '../src/z31/journeyLayout.js';
import {createDmtJourney} from '../src/z31/dmtJourney.js';

function harness(){
  const frame=new THREE.Group(),layout=createJourneyLayout(),driveMap=createJourneyMap(layout);
  const road={frame,layout,driveMap,lightSources:[
    {position:new THREE.Vector3(-4,6.55,-48),color:new THREE.Color(.55,.75,1),power:.4},
    {position:new THREE.Vector3(4,6.55,-96),color:new THREE.Color(.55,.75,1),power:.4},
    {position:new THREE.Vector3(3,27,-200),color:new THREE.Color(1,1,1),power:1},
  ]};
  const settings={values:{lightMist:true,lightMistIntensity:.85}};
  const mist=createLightMist({road,settings,profile:{lightMistCount:8,lightMistLowCount:1,lightMistDistance:150,lightMistLowDistance:80}});
  return {mist,road,settings};
}

test('mist attaches to authored lights and respects elevated road surfaces',()=>{
  const {mist,road}=harness();
  assert.equal(mist.sources.length,2,'high facade/sky sources are not ground light cones');
  assert.ok(mist.sources.every(s=>s.floor<.05&&s.height>6));
  const p=road.layout.segments.find(s=>s.id==='highway').samples.find(p=>p.y>11&&!p.covered);
  road.lightSources=[{position:new THREE.Vector3(p.x,p.y+6.55,p.z),color:new THREE.Color(1,.5,.2),power:.4}];
  const elevated=collectMistSources(road);
  assert.equal(elevated.length,1);assert.ok(Math.abs(elevated[0].floor-p.y)<.1);
  assert.ok(Math.abs(elevated[0].height-6.55)<.1);
  mist.dispose();
});

test('mist remains in route coordinates, distance culls and reduces its draw population',()=>{
  const {mist,road}=harness(),state={rain:true,ignition:true,tape:true};
  mist.update(state,.1,2,{energy:.9});
  assert.equal(mist.shafts.count,2);assert.equal(mist.root.parent,road.frame);
  const matrix=new THREE.Matrix4();mist.shafts.getMatrixAt(0,matrix);
  const original=matrix.elements.slice();
  road.frame.position.x=-5;road.frame.rotation.y=.2;
  mist.update(state,.1,3,{energy:.9});mist.shafts.getMatrixAt(0,matrix);
  assert.deepEqual(matrix.elements,original,'moving the route never drags the lamp within it');
  mist.setQuality(true);mist.update(state,.1,4);
  assert.equal(mist.shafts.count,1);assert.equal(mist.uniforms.distance.value,80);
  road.frame.position.set(0,0,500);mist.update(state,.1,5);
  assert.equal(mist.shafts.count,0);
  assert.equal(mist.root.userData.collisionHeightIgnore,true);
  assert.equal(mist.shafts.userData.collisionHeightIgnore,true);
  assert.equal(mist.diagnostics().extraPasses,0);mist.dispose();
});

test('mist settings restore exact off and do not rebuild material graphs',()=>{
  const {mist,settings}=harness(),material=mist.shafts.material;
  mist.update({rain:true},.1);assert.ok(mist.uniforms.strength.value>0);
  settings.values.lightMist=false;mist.update({},.1);assert.equal(mist.root.visible,false);assert.equal(mist.uniforms.strength.value,0);
  settings.values.lightMist=true;settings.values.lightMistIntensity=0;mist.update({},.1);
  assert.equal(mist.root.visible,false);assert.equal(mist.uniforms.strength.value,0);
  settings.values.lightMistIntensity=1;mist.update({rain:false},.1);
  assert.equal(mist.root.visible,true);assert.ok(mist.uniforms.strength.value>0);
  assert.equal(mist.shafts.material,material);
  let disposed=0;mist.shafts.geometry.addEventListener('dispose',()=>disposed++);
  mist.dispose();mist.dispose();assert.equal(disposed,1);assert.equal(mist.root.parent,null);
});

test('living air shares the journey, clears its pool at zero and respects quality/device gates',()=>{
  const frame=new THREE.Group(),settings={values:{dmtMode:true,dmtEvolution:'hold'}};
  const journey=createDmtJourney({settings});
  const road={frame,lightSources:[{position:new THREE.Vector3(4,6,-14),color:new THREE.Color(1,.5,.2)}]};
  const mist=createLightMist({road,settings,visionJourney:journey,profile:{dmtAirFilamentCount:8,dmtAirFilamentLowCount:1}});
  journey.update(.1);mist.update({},.1);
  assert.equal(mist.uniforms.visionClock,journey.uniforms.clock);
  assert.equal(mist.uniforms.form,journey.uniforms.form);
  assert.equal(mist.filaments.count,2);
  const clock=mist.uniforms.visionClock.value;journey.update(.1,true);mist.update({},.1);
  assert.equal(mist.uniforms.visionClock.value,clock);
  frame.position.set(-4,0,14);frame.updateMatrixWorld(true);mist.update({},.1);
  assert.deepEqual(mist.uniforms.car.value.toArray(),[4,0,-14]);
  mist.setQuality(true);mist.update({},.1);assert.equal(mist.filaments.count,1);
  settings.values.dmtSpatial=false;mist.update({},0);assert.equal(mist.filaments.count,0);
  settings.values.dmtSpatial=true;journey.uniforms.amount.value=0;mist.update({},0);
  assert.equal(mist.uniforms.vision.value,0);assert.equal(mist.filaments.count,0);
  assert.equal(mist.filaments.userData.collisionHeightIgnore,true);
  mist.dispose();
});
