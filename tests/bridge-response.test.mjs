import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {WHEELBASE} from '../src/z31/state.js';
import {createYokohamaLayout,sampleYokohamaRoute} from '../src/z31/yokohama/route.js';
import {createBridgeResponse} from '../src/z31/yokohama/bridgeResponse.js';

const data=JSON.parse(await readFile(new URL('../src/z31/yokohama/map.json',import.meta.url),'utf8'));
const layout=createYokohamaLayout(data);
const response=()=>createBridgeResponse(data,layout.internationalBridge);
const pose=(joint,along,speed,lateral=0)=>({
  x:joint.x+along*joint.dx-lateral*joint.dz,z:joint.z+along*joint.dz+lateral*joint.dx,
  heading:joint.heading,speed,
});

test('the geographic loop hits each named crossing twice with both axles, at the water',()=>{
  const road=response(),state={speed:45},dt=.04;
  assert.deepEqual(road.joints.map(j=>j.wayId).sort(),[25758205,25758205,25831182,25831182,26140002,26140002,283907955,283907955]);
  let inland=false;
  for(let distance=0;distance<layout.length;distance+=state.speed/3.6*dt){
    Object.assign(state,sampleYokohamaRoute(layout,distance));
    road.update(state,dt);
    if(state.jointHits.length)assert.ok(state.harborExposure>.95);
    inland||=state.harborExposure===0;
  }
  assert.ok(inland);
  assert.equal(road.diagnostics().frontHits,4);
  assert.equal(road.diagnostics().rearHits,4);
});

test('both directions use wheelbase and actual speed, including a two-contact frame',()=>{
  for(const [speed,dt] of [[45,1/60],[90,.2],[-9,.05]]){
    const road=response(),joint=road.joints[2],v=speed/3.6;
    const contacts=[];
    for(let frame=0;frame*dt<6/Math.abs(v);frame++){
      const s=pose(joint,-2.5*Math.sign(v)+frame*v*dt,speed);
      road.update(s,dt);
      for(const hit of s.jointHits)contacts.push({...hit,time:frame*dt+hit.delay});
      if(s.jointHits.length){
        assert.ok(s.jointPulse>0&&s.jointPulse<=1);
        assert.equal(s.jointPitch>0,s.jointHits.at(-1).axle==='front');
      }
    }
    assert.deepEqual(contacts.map(c=>c.axle),speed>0?['front','rear']:['rear','front']);
    assert.ok(Math.abs(contacts[1].time-contacts[0].time-WHEELBASE/Math.abs(v))<1e-6);
  }
});

test('no invented rear contact on stopping, teleport, spawn or a parallel street',()=>{
  const road=response(),joint=road.joints[0];
  road.update(pose(joint,-2,36),.1);
  const crossed=pose(joint,-1,36);
  road.update(crossed,.1);
  assert.equal(crossed.jointHits[0].axle,'front');
  const parked=pose(joint,-1,0);
  for(let i=0;i<30;i++)road.update(parked,.02);
  assert.ok(parked.jointPulse<.001);
  road.update(pose(joint,15,36),.1);
  for(let i=-3;i<=3;i++)road.update(pose(joint,i,36,joint.width),.1);
  assert.equal(road.diagnostics().frontHits,1);
  assert.equal(road.diagnostics().rearHits,0);
});
