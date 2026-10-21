import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createNeonCabin} from '../src/z31/neonCabin.js';

function setup(){
  const scene=new THREE.Scene(),city=new THREE.Group(),car=new THREE.Group();scene.add(city,car);
  // Deliberately offset the geometry from its node pivot, like city billboards.
  const geometry=new THREE.PlaneGeometry(2,1).translate(-5,2,-1);
  const sign=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({name:'Cyan neon',emissive:0x10dfff,emissiveIntensity:8}));city.add(sign);
  const neon=createNeonCabin({scene,road:{isUpstreamCity:true,city},cockpit:{car}});
  const lamps=car.children.filter(object=>object.isPointLight);
  const settle=(state={},vibe={},beats=false)=>{for(let i=0;i<180;i++)neon.update({x:0,z:0,heading:0,...state},1/60,vibe,beats);};
  return {neon,lamps,settle};
}

test('cabin washes follow actual sign geometry, pose and heading',()=>{
  const {neon,lamps,settle}=setup();settle();
  assert.ok(neon.diagnostics().sourceCount>0);
  assert.ok(neon.diagnostics().nearestDistance>4,'geometry center is used instead of the node pivot');
  assert.ok(lamps[0].intensity>lamps[1].intensity*5,'left window is closer to the cyan sign');
  assert.ok(lamps[0].color.b>lamps[0].color.r*5);
  assert.equal(lamps.length,2);assert.ok(lamps.every(light=>!light.castShadow&&light.distance<=3));
  const before=lamps[0].intensity;settle({z:-80});assert.ok(lamps[0].intensity<before*.001,'wash fades after driving away');
  settle({heading:Math.PI});assert.ok(lamps[1].intensity>lamps[0].intensity*5,'turning swaps which window faces the sign');
});

test('parked washes stay steady; beat visuals and quality only change fixed lamps',()=>{
  const {neon,lamps,settle}=setup();settle();
  const steady=lamps[0].intensity;settle();assert.ok(Math.abs(lamps[0].intensity-steady)<1e-9);
  settle({}, {playing:true,beat:1,energy:1},false);assert.ok(Math.abs(lamps[0].intensity-steady)<1e-9,'music is optional');
  settle({}, {playing:true,beat:1,energy:1},true);assert.ok(lamps[0].intensity>steady*1.2&&lamps[0].intensity<steady*1.23);
  neon.setQuality(true);settle();assert.ok(lamps[0].intensity<steady);
  neon.setEnabled(false);settle();assert.equal(lamps[0].intensity,0);assert.equal(lamps[1].intensity,0);
  assert.equal(neon.diagnostics().lightCount,2,'turning off keeps the shader light count stable');
  assert.ok(lamps.every(light=>light.visible));
});

test('null and large emissive floor scenes do not invent neon sources',()=>{
  const empty=createNeonCabin({scene:null,road:null,cockpit:null});empty.update({},.016);
  assert.equal(empty.diagnostics().sourceCount,0);assert.equal(empty.diagnostics().lightCount,0);
  const scene=new THREE.Scene(),city=new THREE.Group(),car=new THREE.Group();scene.add(city,car);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.MeshStandardMaterial({name:'Emissive floor',emissive:0xffffff,emissiveIntensity:10}));floor.rotation.x=-Math.PI/2;floor.position.y=1;city.add(floor);
  const neon=createNeonCabin({scene,road:{isUpstreamCity:true,city},cockpit:{car}});neon.update({},.1);
  assert.equal(neon.diagnostics().sourceCount,0);
});

test('nearby modest signs survive hundreds of distant brighter source cells',()=>{
  const scene=new THREE.Scene(),city=new THREE.Group(),car=new THREE.Group();scene.add(city,car);
  const geometry=new THREE.PlaneGeometry(.6,.6);
  const bright=new THREE.MeshStandardMaterial({name:'Distant bright pink sign',emissive:0xff0088,emissiveIntensity:100});
  for(let i=0;i<300;i++){
    const sign=new THREE.Mesh(geometry,bright);sign.position.set(102.5+i*5,2.5,-32.5);city.add(sign);
  }
  const near=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({name:'Nearby modest cyan sign',emissive:0x10dfff,emissiveIntensity:1.2}));near.position.set(-7.5,2.5,-2.5);city.add(near);
  const neon=createNeonCabin({scene,road:{isUpstreamCity:true,city},cockpit:{car}});
  for(let i=0;i<180;i++)neon.update({x:0,z:0,heading:0},1/60);
  const info=neon.diagnostics(),left=car.children.find(light=>light.isPointLight&&light.position.x<0);
  assert.equal(info.sourceCount,301,'all authored cells remain available along the route');
  assert.equal(info.nearbyCandidates,1,'far-away buckets are skipped before source evaluation');
  assert.equal(info.activeSources,1);assert.ok(left.intensity>.1,'nearby modest sign still illuminates the cabin');
  assert.ok(left.color.b>left.color.r*5,'the retained light follows nearby cyan rather than distant pink');
  assert.equal(info.lightCount,2,'source locality does not create more GPU lights');
});
