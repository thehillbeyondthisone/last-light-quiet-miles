import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import {createBridgeTraffic} from '../src/z31/yokohama/bridgeTraffic.js';
import {createYokohamaLayout,createYokohamaDriveMap,sampleYokohamaRoute} from '../src/z31/yokohama/route.js';

const mapData=JSON.parse(await readFile(new URL('../src/z31/yokohama/map.json',import.meta.url),'utf8'));
const layout=createYokohamaLayout(mapData),bridge=layout.internationalBridge;
function fixture(){
  const city=new THREE.Group(),traffic=createBridgeTraffic({city,layout,mapData,bridge});
  const state={...sampleYokohamaRoute(layout,bridge.stations.midspan),speed:45,rain:true};
  return {city,traffic,state};
}

test('opposing vehicles stay on mapped pavement and clear the guided lane for a full cycle',()=>{
  // Several side streets cross the approaches. Check clearance against only
  // the three intended road ribbons, even where a cross street is nearer.
  const {traffic,state}=fixture();
  const segments=layout.segments.filter(s=>['road-328071944','road-25758205','road-36114184'].includes(s.id));
  const map=createYokohamaDriveMap({...layout,segments});
  const passes=new Map();
  let faint=false;
  for(let i=0;i<420;i++){
    traffic.update(state,.1);
    const info=traffic.diagnostics();
    for(const car of info.vehicles){
      const road=map.sample(car.x,car.z);
      assert.ok(info.wayIds.includes(Number(road.segmentId.slice(5))));
      assert.ok(road.lateralDistance<1.55);
      assert.ok(Math.abs(car.y-bridge.elevation(car.x,car.z)-.035)<.02);
      assert.ok(layout.samples.every(p=>Math.hypot(p.x-car.x,p.z-car.z)>20));
      faint ||= car.power<.05;
    }
    const p=state.bridgePass;
    if(!p)continue;
    assert.ok(Math.abs(Math.hypot(p.pan,p.front)-1)<1e-6);
    assert.ok(p.pan>0&&p.speed>30&&p.speed<45);
    const bearings=passes.get(p.kind)||[];
    bearings.push(p.front);passes.set(p.kind,bearings);
  }
  assert.ok(faint,'the lamps fade at the ends of the road');
  for(const kind of ['car','truck']){
    const bearings=passes.get(kind);
    assert.ok(Math.max(...bearings)>.8&&Math.min(...bearings)<-.8);
  }
  assert.equal(state.speed,45);
});

test('bridge spray and headlight positions track the pass with no new lights or rain obstacles',()=>{
  const {city,traffic,state}=fixture();
  traffic.update(state,0);
  const info=traffic.diagnostics(),lamp=traffic.movingLightSources[0],start=lamp.position.clone();
  assert.ok(info.wetPlumes>0&&state.bridgePass&&lamp.power>0);
  assert.equal(info.additionalRenderTargets,0);
  assert.equal(info.collisionChanges,false);
  assert.ok(city.children[0].userData.collisionHeightIgnore);
  let draws=0;
  city.traverse(o=>{
    assert.ok(!o.isLight);
    if(o.isMesh)draws++;
    if(o.isInstancedMesh){
      assert.ok(o.userData.collisionHeightIgnore&&!o.material.depthWrite);
      assert.ok(o.count<=o.instanceMatrix.count);
    }
  });
  assert.ok(draws<=5);
  traffic.setQuality(true);traffic.update(state,.1);
  assert.ok(lamp.position.distanceTo(start)>1);
  assert.equal(traffic.diagnostics().wetPlumes,0);
  traffic.setQuality(false);state.rain=false;traffic.update(state,.1);
  assert.equal(traffic.diagnostics().wetPlumes,0);
  state.roadSegment='road-25758205';traffic.update(state,.1);
  assert.equal(traffic.diagnostics().visible,0,'no ghost cars if the player drives onto the opposing deck');
  assert.equal(state.bridgePass,null);
  assert.ok(traffic.movingLightSources.every(source=>source.power===0));
  state.roadSegment=null;state.x+=2000;traffic.update(state,.1);
  assert.equal(traffic.diagnostics().visible,0);
  assert.equal(state.bridgePass,null);
});
