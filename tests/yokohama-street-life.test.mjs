import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import {createYokohamaDriveMap,createYokohamaLayout} from '../src/z31/yokohama/route.js';
import {polygonGeometry} from '../src/z31/yokohama/geometry.js';
import {unpackSkyline} from '../src/z31/yokohama/skyline.js';
import {streetPlaces} from '../src/z31/yokohama/streetPlaces.js';
import {createStreetLife} from '../src/z31/yokohama/streetLife.js';
import {signs} from '../src/z31/yokohama/shopfrontAtlas.js';
import {createNeonCabin} from '../src/z31/neonCabin.js';

const load=file=>readFile(new URL('../'+file,import.meta.url));
const map=JSON.parse(await load('src/z31/yokohama/map.json'));
const treeData=JSON.parse(await load('src/z31/yokohama/treePositions.json'));
const bytes=await load('public/yokohama/skyline.bin');
const model=unpackSkyline(JSON.parse(await load('public/yokohama/skyline.json')),
  bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const layout=createYokohamaLayout(map);

test('all illuminated shops attach to the shipped OSM and PLATEAU wall triangles',()=>{
  const places=streetPlaces(layout,model);
  assert.equal(places.filter(p=>p.id).length,35);
  const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const ray=new THREE.Raycaster();
  for(const {id,design,width,x,z,yaw} of places){
    if(!id)continue;
    const plateau=typeof id==='string';
    const b=plateau?model.buildings.find(b=>b.id.slice(5,13)===id):map.buildings.find(b=>b.id===id);
    assert.ok(b);
    const geometry=plateau?model.geometry(b):polygonGeometry(b.points,{height:b.height,base:-.05});
    const mesh=new THREE.Mesh(geometry,material);
    const normal=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    ray.ray.direction.copy(normal).negate();
    for(const y of [1.7,4.25,signs[design][6]===undefined?6.2:3.4]){
      for(const step of [-.48,0,.48]){
        ray.ray.origin.set(x+normal.z*step*width,y,z-normal.x*step*width).addScaledVector(normal,1);
        const [hit]=ray.intersectObject(mesh);
        assert.ok(hit&&Math.abs(hit.distance-1)<.15,'detached '+design+' at '+id);
      }
    }
    geometry.dispose();
  }
  material.dispose();
  const fallback=streetPlaces(layout,{buildings:[],replaced:new Set()});
  assert.ok(fallback.every(p=>typeof p.id!=='string'));
  assert.ok(fallback.some(p=>typeof p.id==='number'));
});

function scene(){
  const city=new THREE.Group();
  // This exercises the actual batched geometry without needing a DOM canvas.
  const atlas={texture:new THREE.Texture(),tiles:new Proxy({},{get:()=>[0,0,1,1]})};
  return {city,street:createStreetLife({city,layout,model,atlas})};
}

test('shop fixtures, vending machines and signs stay off mapped roads and clear of tree trunks',()=>{
  const {city}=scene(),drive=createYokohamaDriveMap(layout);
  assert.equal(city.children.length,3);
  for(const mesh of city.children){
    if(mesh.material.transparent){
      assert.ok(mesh.userData.collisionHeightIgnore&&!mesh.material.depthWrite);
      continue;
    }
    const pos=mesh.geometry.getAttribute('position');
    assert.ok(pos.array.every(Number.isFinite));
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),z=pos.getZ(i);
      assert.ok(!drive.isDrivable(x,z));
      if(pos.getY(i)<2)assert.ok(!treeData.positions.some(([a,b])=>(x-a)**2+(z-b)**2<.16));
    }
  }
});

test('a vending pair washes the nearer window with cool light using the existing cabin sampler',()=>{
  const {street}=scene();
  const cabin=createNeonCabin({road:{lightSources:street.cabinEmitters}});
  cabin.update(layout.samples.find(p=>p.distance>=20),.1);
  const left=cabin.windowLight(0),right=cabin.windowLight(1);
  assert.ok(left.power>.05&&left.power>right.power);
  assert.ok(left.color.b>left.color.r);
  assert.equal(cabin.diagnostics().passes,0);
});

test('street detail keeps the same three batches and trims distant geometry at low quality',()=>{
  const {city,street}=scene();
  const streetView=layout.samples.find(p=>p.distance>=2660);
  street.update(streetView,.25);
  const full=street.diagnostics();
  assert.equal(full.additionalRenderTargets,0);
  assert.equal(full.vendingMachines,30);
  assert.ok(full.visible>=15&&full.triangles<6500);
  street.setQuality(true);
  street.update(streetView,.25);
  const low=street.diagnostics();
  assert.ok(low.visible<full.visible&&low.triangles<full.triangles);
  assert.equal(low.triangles,city.children.reduce((count,o)=>count+o.geometry.drawRange.count/3,0));
  street.update({x:9999,z:9999},.25);
  assert.ok(city.children.every(o=>!o.visible));
  street.update(layout.spawn,.25);
  assert.ok(street.diagnostics().visible>0);
});
