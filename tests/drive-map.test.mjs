import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createDriveMap} from '../src/z31/driveMap.js';

// Feed captured hit positions through the real map classification/flood fill.
// The original failure was an upward back face above car clearance blocking the road.
async function ceilingMap(height){
  const scene=new THREE.Scene(),root=new THREE.Group();scene.add(root);
  const resolution=40;let pass=0,target=null;
  const renderer={
    xr:{enabled:true},getRenderTarget:()=>target,setRenderTarget:value=>{target=value;},
    getClearColor:color=>color.set(0),getClearAlpha:()=>1,
    setClearColor(){},clear(){},render(){},
    async readRenderTargetPixelsAsync(){
      const pixels=new Float32Array(resolution*resolution*4);
      if(pass++===5)pixels.set([0,height,-5,.5]);
      return pixels;
    },
  };
  return createDriveMap({renderer,scene,root,resolution,size:20,openEnd:100,seal:.1});
}

test('an overhead sign above vehicle clearance does not become an invisible roadblock',async()=>{
  for(const height of [2.35,2.85,3.4]){
    const map=await ceilingMap(height);
    assert.equal(map.isDrivable(0,-5),true,`sign at ${height} m must leave the road open`);
    assert.equal(map.footprintFree(0,-2.3,0),true);
  }
});

test('a back face below vehicle clearance still blocks the car footprint',async()=>{
  const map=await ceilingMap(1.8);
  assert.equal(map.isDrivable(0,-5),false);
  assert.equal(map.footprintFree(0,-2.3,0),false);
});

test('closed kiosk walls keep a high-ceiling interior outside the reachable road',async()=>{
  const resolution=80,size=40,cell=size/resolution,scene=new THREE.Scene(),root=new THREE.Group();scene.add(root);
  const walls=[],roof=[];
  // Closed 4 x 5 m kiosk. Its 3 m ceiling clears the vehicle; the low wall
  // captures, followed by the sealed flood fill, must still exclude its interior.
  for(let x=3;x<=7;x+=cell)walls.push([x,1,-5,1],[x,1,-10,1]);
  for(let z=-10;z<=-5;z+=cell){
    walls.push([3,1,z,1],[7,1,z,1]);
    for(let x=3;x<=7;x+=cell)roof.push([x,3,z,.5]);
  }
  let pass=0,target=null;
  const renderer={
    xr:{enabled:true},getRenderTarget:()=>target,setRenderTarget:value=>{target=value;},
    getClearColor:color=>color.set(0),getClearAlpha:()=>1,
    setClearColor(){},clear(){},render(){},
    async readRenderTargetPixelsAsync(){
      const pixels=new Float32Array(resolution*resolution*4),capture=pass++;
      const hits=capture<5?walls:capture===5?roof:[];
      hits.forEach((hit,i)=>pixels.set(hit,i*4));return pixels;
    },
  };
  const map=await createDriveMap({renderer,scene,root,resolution,size,seal:.5,openEnd:100});
  assert.equal(map.isDrivable(0,-7.5),true,'pavement outside the kiosk remains reachable');
  assert.equal(map.isDrivable(3,-7.5),false,'the kiosk wall remains an obstacle');
  assert.equal(map.isDrivable(5,-7.5),false,'the enclosed interior cannot enter the road flood fill');
  assert.ok(map.counts().openUnreachable>0,'the high ceiling does not need the old inside-shell tag to exclude the interior');
});
