import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createJourneyLayout,createJourneyMap} from '../src/z31/journeyLayout.js';
import {createJourneyLife,sampleJourneyRoute,sampleJourneyChapter} from '../src/z31/journeyLife.js';
import {createJourneyRoadGeometry} from '../src/z31/journey.js';

test('a parked title start brings the ferry across Bay 03 in the first minute, independent of loading time',()=>{
  const world=createJourneyLife({frame:new THREE.Group(),layout:createJourneyLayout()});
  const ship=world.root.getObjectByName('Journey / harbor night ferry');
  const state={x:687.5,z:-6.65,heading:-Math.PI/2,roadSegment:'overlook',parked:true};
  world.update(state,.1,16);assert.ok(ship.position.z>170);
  world.startAtBay(16);
  world.update(state,.1,16);assert.ok(ship.position.z>30&&ship.position.z<40);
  assert.notEqual(state.ambientEvent?.kind,'ship');
  world.update(state,.1,67);assert.ok(Math.abs(ship.position.z-state.z)<1);
  assert.equal(state.ambientEvent?.kind,'ship');
  assert.equal(state.x,687.5);
});

test('opposing scenic vehicles follow the elevated route and keep clear of the cruise center',()=>{
  const layout=createJourneyLayout(),route=layout.routes.highway,map=createJourneyMap(layout);
  let elevated=false,covered=false;
  for(let d=0;d<route.length;d+=17){
    const center=sampleJourneyRoute(route,d),truck=sampleJourneyRoute(route,d,-3.5,true);
    assert.ok(Math.abs(Math.hypot(truck.x-center.x,truck.z-center.z)-3.5)<1e-8);
    assert.ok(Math.abs(Math.cos(truck.heading-center.heading)+1)<1e-8);
    assert.ok(Math.abs(truck.y-center.y)<1e-8);
    elevated||=truck.y>11;covered||=truck.covered;
    assert.ok(map.isDrivable(truck.x,truck.z,{y:truck.y,segmentId:truck.covered?'highway':undefined}));
  }
  assert.ok(elevated);assert.ok(covered);
  const a=sampleJourneyRoute(route,.01),b=sampleJourneyRoute(route,route.length-.01);
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.025,'route wrapping is physically continuous');
});

test('road wetness coordinates preserve metric distance, cover and lateral width independently of tiled PBR UVs',()=>{
  const layout=createJourneyLayout(),geometry=createJourneyRoadGeometry(layout.segments,layout.parkingBays);
  const lateral=geometry.attributes.surfaceUV,profile=geometry.attributes.surfaceProfile;
  assert.equal(lateral.count,geometry.attributes.position.count);assert.equal(profile.count,lateral.count);
  let offset=0,covered=0;
  for(const segment of layout.segments){
    segment.samples.forEach((p,i)=>{
      assert.ok(Math.abs(lateral.getX(offset+i*2)+segment.width/2)<1e-6);
      assert.ok(Math.abs(lateral.getY(offset+i*2)-p.distance)<.001);
      assert.equal(profile.getY(offset+i*2),p.covered?1:0);covered+=profile.getY(offset+i*2);
    });
    offset+=segment.samples.length*2;
  }
  assert.ok(covered>20);geometry.dispose();
});

test('living journey emits spatial encounters, budgets spray, and stays outside rain collision and driving physics',()=>{
  const layout=createJourneyLayout(),frame=new THREE.Group(),life=createJourneyLife({frame,layout});
  assert.equal(life.root.userData.collisionHeightIgnore,true);
  assert.equal(life.diagnostics().additionalRenderTargets,0);
  assert.equal(life.diagnostics().collisionChanges,false);
  const truck=sampleJourneyRoute(layout.routes.highway,880,-3.5,true);
  const state={x:truck.x+10,z:truck.z,heading:0,rain:true,weatherIntensity:.8,roadZone:'Bay Expressway'};
  life.update(state,1/60,0);
  assert.equal(state.ambientEvent.kind,'truck');assert.ok(Math.abs(state.ambientEvent.pan)<=1);
  assert.equal(state.journeyChapter,'ABOVE THE CITY');
  const spray=[];life.root.traverse(o=>{if(/wheel spray/.test(o.name))spray.push(o);});
  assert.equal(spray.length,2);assert.ok(spray.some(o=>o.visible));
  assert.ok(spray.every(o=>o.userData.collisionHeightIgnore&&!o.material.depthWrite));
  life.setQuality(true);life.update(state,1/60,0);assert.ok(spray.every(o=>!o.visible));
  assert.equal(life.diagnostics().low,true);
  life.setQuality(false);state.rain=false;life.update(state,1/60,0);assert.ok(spray.every(o=>!o.visible));
  Object.assign(state,{x:5000,z:5000});life.update(state,.25,0);assert.equal(state.ambientEvent,null);
});

test('tunnel, coast and overlook have different authored chapters without moving the tracked viewpoint',()=>{
  assert.equal(sampleJourneyChapter({roadCovered:true}),'AMBER PASSAGE');
  assert.equal(sampleJourneyChapter({roadZone:'Coast road'}),'THE WATER OPENS');
  assert.equal(sampleJourneyChapter({roadZone:'Bay overlook'}),'STAY A WHILE');
  const frame=new THREE.Group(),life=createJourneyLife({frame,layout:createJourneyLayout()});
  const pose={x:676,z:0,heading:1.3,roadZone:'Bay overlook',roadHeight:0};
  life.update(pose,.05,210);
  assert.deepEqual([pose.x,pose.z,pose.heading,pose.roadHeight],[676,0,1.3,0]);
  assert.equal(pose.ambientEvent.kind,'ship');
});

test('a parked Z31 can trade a two-note signal with the passing ferry on the scene clock',()=>{
  const frame=new THREE.Group(),life=createJourneyLife({frame,layout:createJourneyLayout()});
  const car={x:687.5,z:-6.65,heading:-Math.PI/2,parked:true,hornAt:-10};
  life.startAtBay(0);
  const boat=frame.getObjectByName('Journey / harbor night ferry');
  const mast=boat.children.find(o=>o.isSprite&&o.position.y>10);
  const replies=new Map();
  let firstLight=null;
  for(let step=0;step<250;step++){
    const t=step/30;
    if([30,50,60,150].includes(step))car.hornAt=t;
    life.update(car,1/30,t);
    if(!firstLight&&mast.scale.x>4)firstLight=t;
    const event=car.ambientEvent;
    if(event?.kind==='reply'&&!replies.has(event.id))replies.set(event.id,t);
  }
  assert.equal(car.ferryInRange,true);
  assert.equal(replies.size,2);
  const [first,second]=replies.values();
  assert.ok(first-firstLight>.4&&first-firstLight<.6);
  assert.ok(Math.abs(second-first-20/30)<.04);
  assert.equal(mast.scale.x,4);
  car.parked=false;car.hornAt=14;
  life.update(car,.05,14);
  assert.equal(car.ferryInRange,false);
  life.update(car,.05,16.3);
  assert.notEqual(car.ambientEvent?.kind,'reply');
  car.parked=true;life.update(car,.05,410);
  assert.equal(car.ferryInRange,false);
});
