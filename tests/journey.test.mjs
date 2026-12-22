import test from 'node:test';
import assert from 'node:assert/strict';
import {bayListeningPose,createJourneyLayout,createJourneyMap} from '../src/z31/journeyLayout.js';
import {createJourneyGuide} from '../src/z31/journeyGuide.js';
import {advanceDrive} from '../src/z31/driveStep.js';
import {createState,tick} from '../src/z31/state.js';

function setup(preference='highway',pace=1){
  const layout=createJourneyLayout(),map=createJourneyMap(layout),guide=createJourneyGuide({map,getPreference:()=>preference,getPace:()=>pace});
  const state=Object.assign(createState(),{x:.5,z:0,ignition:true,parked:false,gear:'D',cruise:true,targetSpeed:75});
  return {layout,map,guide,state};
}
function frame(a,dt,input={}){
  const guidance=a.guide.update(a.state,dt,input);
  tick(a.state,dt,guidance?{...input,steer:guidance.steer,cruiseSpeedLimit:guidance.speedLimit}:input,a.map);
  const surface=a.guide.surface(a.state);
  Object.assign(a.state,{roadHeight:surface.y,roadSegment:surface.segmentId,roadPitch:surface.pitch});
  return surface;
}

test('the authored route has two closed physical loops, a covered tunnel and bounded spatial collision',()=>{
  const a=setup();
  assert.ok(a.layout.routes.city.length>2500);assert.ok(a.layout.routes.highway.length>4400);
  for(const route of Object.values(a.layout.routes)){
    assert.deepEqual([route.samples[0].x,route.samples[0].z],[route.samples.at(-1).x,route.samples.at(-1).z]);
    assert.ok(route.samples.every(p=>Number.isFinite(p.y)&&Math.abs(p.pitch)<.13));
  }
  const p=a.layout.segments.find(s=>s.id==='highway').samples.find(p=>p.covered);
  assert.ok(p.y>8);assert.equal(a.map.sample(p.x,p.z,{segmentId:'highway',y:p.y}).covered,true);
  assert.equal(a.map.footprintFree(.5,-80,0),true);
  assert.equal(a.map.footprintFree(1000,1000,0),false);
  assert.ok(a.map.counts().spatialBuckets<500);
});

test('repeated probes in one cell respect deck height, tie order and retained samples',()=>{
  const segment=(id,y)=>({id,width:10,samples:[{x:-4,y,z:0,distance:0},{x:4,y,z:0,distance:8}]});
  const map=createJourneyMap({segments:[segment('street',0),segment('deck',8)],parkingBays:[]});
  const first=map.nearest(-1,0);
  assert.equal(first.segmentId,'street');
  assert.equal(map.nearest(1,0,{height:8}).segmentId,'deck');
  map.setHint({segmentId:'deck',y:8});
  assert.equal(map.sample(2,0).y,8);
  assert.equal(map.isDrivable(1,0,{y:4}),false);
  assert.equal(map.nearest(1000,1000),null);
  assert.equal(first.x,-1);assert.equal(first.y,0);
  assert.deepEqual(map.nearest(-1,0,null),first);
});

for(const [preference,dt] of [['city',.05],['highway',.05],['highway',1/60]]){
  test(`real driving physics completes the ${preference} tour at ${Math.round(1/dt)} Hz without contact or repositioning`,()=>{
    const a=setup(preference);let maxHeight=0,maxSpeed=0,covered=false,maxStep=0;
    for(let time=0;time<600&&a.guide.diagnostics().laps<1;time+=dt){
      const {x,z}=a.state,p=frame(a,dt);maxHeight=Math.max(maxHeight,p.y);maxSpeed=Math.max(maxSpeed,a.state.speed);covered||=p.covered;
      maxStep=Math.max(maxStep,Math.hypot(a.state.x-x,a.state.z-z));
      assert.equal(a.state.contacts||0,0,`collision at ${time.toFixed(2)}s (${a.state.x},${a.state.z})`);
    }
    assert.equal(a.guide.diagnostics().laps,1);assert.equal(a.guide.diagnostics().cuts,0);
    assert.ok(a.state.travel>a.layout.routes[preference].length-8);assert.ok(maxStep<75/3.6*dt+.02);
    assert.ok(maxSpeed>(preference==='highway'?65:30));
    assert.equal(covered,preference==='highway');assert.ok(preference==='highway'?maxHeight>11.9:maxHeight<.25,`unexpected height ${maxHeight}`);
  });
}

test('a branch choice waits for the next junction and manual controls immediately release cruise guidance',()=>{
  const a=setup(),p=a.layout.segments.find(s=>s.id==='highway').samples.find(p=>p.distance>850);
  Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadSegment:'highway',speed:55});
  frame(a,.05);assert.equal(a.guide.diagnostics().route,'highway');
  const before=[a.state.x,a.state.z,a.state.heading];a.guide.setPreference('city');
  assert.deepEqual([a.state.x,a.state.z,a.state.heading],before);
  frame(a,.05);assert.equal(a.guide.diagnostics().route,'highway');
  frame(a,.05,{steer:.2});assert.equal(a.guide.diagnostics().status,'manual');
  a.state.cruise=false;frame(a,.05);a.state.cruise=true;frame(a,.05);
  assert.equal(a.guide.diagnostics().active,true);assert.equal(a.guide.diagnostics().route,'highway');
  frame(a,.05,{throttle:1});assert.equal(a.state.cruise,false);
});

test('overlook apron is connected and the car cannot leave its outside edge',()=>{
  const a=setup(),bay=a.layout.parkingBays[0];a.map.setHint({y:0});
  const coast=a.layout.segments.find(s=>s.id==='return').samples.filter(p=>p.x>600).reduce((a,b)=>Math.abs(b.z)<Math.abs(a.z)?b:a);
  assert.equal(a.map.footprintFree(coast.x,coast.z,coast.heading),true);
  assert.equal(a.map.footprintFree(660,0,0),true);
  assert.equal(a.map.footprintFree(bay.x,bay.z,0),true);
  assert.equal(a.map.footprintFree(bay.x+bay.width*.32,bay.z+bay.length*.32,0),false,'kiosk stays solid');
  assert.equal(a.map.footprintFree(bay.x+bay.width/2+2,bay.z,0),false);
});

function fromBay(hz=30,offset=0){
  const a=setup('city'),pose=bayListeningPose(a.layout.parkingBays[0]);
  Object.assign(a.state,{x:pose.x+offset,z:pose.z-offset,heading:pose.heading+offset*.16,
    roadHeight:pose.y,roadSegment:'overlook',targetSpeed:85});
  a.step=input=>advanceDrive(a.state,1/hz,input,a.map,a.guide);
  return a;
}

test('Bay 03 pulls out under 10 km/h, rejoins the coast and starts a fresh trip at East Port',()=>{
  for(const [hz,offset] of [[5,-.8],[30,.8],[90,0]]){
    const {state:s,guide,step}=fromBay(hz,offset);
    assert.ok(guide.canLeaveBay(s));
    let slow=false;
    for(let i=0;i<25*hz&&s.z<40;i++){
      const {x,z}=s;
      step();
      if(guide.diagnostics().status==='leaving-bay'){
        assert.ok(s.speed<=10);
        assert.ok(Math.hypot(s.x-x,s.z-z)<=10/3.6/hz+.001);
        slow=true;
      }
    }
    assert.ok(slow&&s.z>=40&&s.cruise);
    assert.equal(guide.diagnostics().status,'following');
    assert.equal(guide.diagnostics().route,'city');
    if(hz===5){
      for(let i=0;i<hz*150&&s.z>-290;i++)step();
      assert.ok(s.z<=-290);
      assert.equal(guide.surface(s).segmentId,'local');
      assert.equal(guide.diagnostics().laps,0);
    }
    assert.equal(s.contacts||0,0);
  }
});

test('the pullout is specific to the listening spot and yields to either pedal or the wheel',()=>{
  for(const key of [{directSteer:true},{steer:-.7},{throttle:-1},{throttle:1}]){
    const {state:s,guide,step}=fromBay();
    for(const offset of [{heading:s.heading+Math.PI},{x:s.x-5},{speed:5}]){
      assert.ok(!guide.canLeaveBay({...s,...offset}));
    }
    for(let i=0;i<70;i++)step();
    assert.equal(guide.diagnostics().status,'leaving-bay');
    const before=s.speed;
    step(key);
    assert.equal(s.cruise,false);
    assert.equal(guide.diagnostics().status,'manual');
    if(!key.throttle)assert.ok(s.speed<before);
    assert.equal(s.targetSpeed,85);
  }
});

test('alternate preference drives one expressway lap followed by a local lap continuously',()=>{
  const a=setup('mixed'),branches=new Set();let last=a.state.travel;
  for(let time=0;time<1000&&a.guide.diagnostics().laps<2;time+=.05){
    const p=frame(a,.05);if(p.segmentId==='local'||p.segmentId==='highway')branches.add(p.segmentId);
    assert.equal(a.state.contacts||0,0);assert.ok(a.state.travel>=last);last=a.state.travel;
  }
  assert.equal(a.guide.diagnostics().laps,2);assert.deepEqual([...branches].sort(),['highway','local']);
  assert.equal(a.guide.diagnostics().cuts,0);
});

test('NSANE pace completes both physical loops faster with continuous collision and braking preview',t=>{
  const results=[];
  for(const preference of ['highway','city']){
    const laps=[];
    for(const pace of [1,1.2]){
      const a=setup(preference,pace);a.state.targetSpeed=95;
      let time=0,maxSpeed=0,maxStep=0;
      for(;time<600&&a.guide.diagnostics().laps<1;time+=.05){
        const {x,z}=a.state;frame(a,.05);
        maxSpeed=Math.max(maxSpeed,a.state.speed);maxStep=Math.max(maxStep,Math.hypot(a.state.x-x,a.state.z-z));
        assert.equal(a.state.contacts||0,0,`${preference} pace ${pace}: contact at ${time.toFixed(2)} s`);
      }
      assert.equal(a.guide.diagnostics().laps,1);assert.equal(a.guide.diagnostics().cuts,0);
      assert.ok(maxStep<95/3.6*.05+.02,'Actual travel must remain consistent with the driving clock');
      assert.ok(maxSpeed<=95);
      laps.push({pace,seconds:time,maxSpeed});
    }
    assert.ok(laps[1].seconds<laps[0].seconds*.9,'The faster treatment must measurably change a complete drive, not only its dashboard number');
    if(preference==='highway')assert.ok(laps[1].maxSpeed>85);
    results.push({preference,laps});
  }
  t.diagnostic(JSON.stringify(results));
});
