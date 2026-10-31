import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {EAST_PORT_BLOCKS,eastPortPosition,createEastPortDriveMap} from '../src/z31/eastPortLayout.js';
import {createCruiseGuide} from '../src/z31/cruiseGuide.js';
import {createState,tick} from '../src/z31/state.js';
import {buildLane} from '../src/z31/traffic.js';
const metadata=JSON.parse(fs.readFileSync(new URL('../public/east-port/kit-metadata.json',import.meta.url)));

test('East Port runtime asset contains only the exported kit and its authored material batches',()=>{
  const bytes=fs.readFileSync(new URL('../public/east-port/city-kit.glb',import.meta.url));
  const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  assert.equal(gltf.scenes.length,1);assert.equal(gltf.scenes[0].name,'East Port runtime export');
  assert.equal(gltf.meshes.length,1);assert.equal(gltf.meshes[0].primitives.length,22);
  assert.ok(metadata.summary.triangles<100000);assert.ok(bytes.length<8*1024*1024);
  assert.ok(gltf.materials.some(m=>m.extras?.echoFacade));
});

test('East Port map keeps the full main street clear while blocking curbs, shop interiors and route ends',()=>{
  const map=createEastPortDriveMap(metadata);
  for(let z=0;z>=-152;z-=.25)assert.ok(map.footprintFree(0,z,0),`clear street at ${z}`);
  assert.equal(map.footprintFree(5.8,-20,0),false);
  assert.equal(map.footprintFree(-5,-20,0),false);
  assert.equal(map.footprintFree(0,-158,0),false);
  assert.ok(map.footprintFree(2.5,-52,-Math.PI/2),'a sideways car remains clear before reaching the curb');
  assert.ok(metadata.colliders.every(c=>!c.name.startsWith('EP_SidewalkJoint')),'ground-level decorative seams are not obstacles');
  for(const block of EAST_PORT_BLOCKS){
    const shop=eastPortPosition([-2.8,7,0],block),alley=eastPortPosition([5.3,12,0],block);
    assert.equal(map.isDrivable(shop.x,shop.z),false);
    assert.equal(map.isDrivable(alley.x,alley.z),true);
  }
});

test('normal cruise drives through all three East Port blocks and stops without touching collision',()=>{
  const map=createEastPortDriveMap(metadata),guide=createCruiseGuide({map});
  const state=Object.assign(createState(),{ignition:true,parked:false,gear:'D',cruise:true});
  let minZ=0;
  for(let i=0;i<55*60;i++){
    const control=guide.update(state,1/60,{});
    tick(state,1/60,control?{steer:control.steer,cruiseSpeedLimit:control.speedLimit}:{},map);
    minZ=Math.min(minZ,state.z);
    assert.equal(state.bumped,false,`no contact at ${state.x}, ${state.z}`);
    if(i>600&&state.speed===0&&guide.diagnostics().status==='route-end')break;
  }
  assert.ok(minZ<-145,`cruise reached ${minZ}`);
  assert.equal(state.contacts||0,0);assert.equal(state.targetSpeed,55);
  assert.equal(guide.diagnostics().status,'route-end');
});

test('optional traffic keeps a straight main-street lane beside the service-alley openings',()=>{
  const lane=buildLane(createEastPortDriveMap(metadata,{includeAlleys:false}));
  for(let z=-5;z>=-150;z-=.5){assert.ok(Math.abs(lane.x(z)-.5)<.3);assert.ok(lane.halfWidth(z)<6);}
});
