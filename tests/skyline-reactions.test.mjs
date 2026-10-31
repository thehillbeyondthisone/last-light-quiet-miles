import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {uniform} from 'three/tsl';
import {createSkylineReactions} from '../src/z31/skylineReactions.js';
import {createEchoCity} from '../src/z31/echoCity.js';

function fixture(){
  const scene=new THREE.Scene(),frame=new THREE.Group(),city=new THREE.Group();scene.add(frame);frame.add(city);
  const warm=new THREE.MeshStandardMaterial({name:'MC_Sodium amber.001',emissive:0xffb460,emissiveIntensity:2.2});
  const roof=new THREE.MeshStandardMaterial({name:'MC_Harbor siding.001',color:0x14252c});roof.userData.echoFacade=true;
  const steel=new THREE.MeshStandardMaterial({name:'MC_Galvanized rails.001'});
  function mesh(name,material,kind,skyline=true){
    const object=new THREE.Mesh(new THREE.BoxGeometry(30,80,30),material);object.name=name;
    object.position.set(-360,40,-220);object.userData={journeyChunk:skyline?'skyline':'road',journeyMaterial:kind,distantScenery:skyline};city.add(object);return object;
  }
  return {road:{city,frame},windows:mesh('MC_skyline / warm',warm,'warm'),facade:mesh('MC_skyline / roof',roof,'roof'),
    beacon:mesh('MC_skyline / steel',steel,'steel'),roadLamp:mesh('MC_roads / warm',warm,'warm',false),warm,roof};
}
const levels={gate:1,energy:.75,bass:.8,mid:.5,high:.2,hue:.4,spectrum:new Float32Array(16).fill(.7)};
const state={x:60,z:-240,heading:.2,ignition:true,tape:true,volume:.6};

test('distant window batches animate without replacing shared road lamps, adding geometry or touching navigation lights',()=>{
  const f=fixture(),originals=f.road.city.children.map(mesh=>({mesh,geometry:mesh.geometry,material:mesh.material}));
  const effect=createSkylineReactions({road:f.road});
  assert.notEqual(f.windows.material,f.warm);assert.notEqual(f.facade.material,f.roof);
  assert.equal(f.roadLamp.material,f.warm);assert.equal(f.beacon.material,originals[2].material);
  assert.ok(f.windows.material.isMeshStandardNodeMaterial);assert.ok(f.windows.material.emissiveNode);
  for(const {mesh,geometry} of originals)assert.equal(mesh.geometry,geometry);
  assert.deepEqual([effect.diagnostics().meshes,effect.diagnostics().windowBatches],[2,1]);
  assert.equal(effect.diagnostics().extraDrawCalls,0);assert.equal(effect.diagnostics().extraRenderTargets,0);assert.equal(effect.diagnostics().extraPasses,0);
  effect.dispose();effect.dispose();for(const {mesh,material} of originals)assert.equal(mesh.material,material);
});

test('far skyline follows phrases more slowly than nearby windows and obeys audio/brightness gates',()=>{
  const f=fixture(),settings={values:{reactiveBuildings:true,intensity:1.5,buildingIntensity:1.4}};
  const effect=createSkylineReactions({road:f.road,settings});
  for(let i=0;i<5;i++)effect.update(state,.1,levels);
  const d=effect.diagnostics();assert.ok(d.musicGain>0);assert.ok(d.fastEnergy>d.slowEnergy*2);assert.ok(d.slowEnergy>0);
  for(const offState of [{...state,muted:true},{...state,ignition:false},{...state,volume:0},{...state,tape:false}]){
    effect.update(offState,.1,levels);assert.equal(effect.diagnostics().musicGain,0);
  }
  settings.values.reactiveBuildings=false;effect.update(state,.1,levels);assert.equal(effect.diagnostics().musicGain,0);
  settings.values.reactiveBuildings=true;settings.values.intensity=0;effect.update(state,.1,levels);assert.equal(effect.diagnostics().musicGain,0);
  settings.values.intensity=1.5;effect.update(state,.1,{gate:1});assert.equal(effect.diagnostics().musicGain,0,'a stale gate with no music cannot light towers');
  effect.dispose();
});

test('skyline shares actual Echo history and MilkDrop output while keeping material restoration ordered',()=>{
  const f=fixture(),settings={values:{echoCity:true,echoLead:1.8,echoDuration:1.6,milkdrop:true}},echoCity=createEchoCity({road:f.road,settings});
  const echoMaterial=f.facade.material;echoCity.setEnabled(true);echoCity.trigger(state);echoCity.update(state,.1,{},false,levels);
  const milkdrop={texture:new THREE.DataTexture(new Uint8Array([120,80,255,255]),1,1),uniforms:{gate:uniform(1),gain:uniform(.8)}};
  const effect=createSkylineReactions({road:f.road,settings,echoCity,milkdrop});effect.update(state,.1,levels);
  assert.equal(effect.diagnostics().echoPhrases,1);assert.ok(effect.diagnostics().echoGain>0);
  assert.equal(effect.diagnostics().sharedMilkdrop,true);assert.equal(effect.diagnostics().milkdropGain,.8);
  assert.equal(effect.uniforms.lead.value,1.8);assert.equal(effect.uniforms.duration.value,1.6);assert.equal(effect.uniforms.echoClock.value,echoCity.timeline.time);
  echoCity.setEnabled(false);milkdrop.uniforms.gate.value=0;effect.update(state,.1,levels);
  assert.equal(effect.diagnostics().echoGain,0);assert.equal(effect.diagnostics().milkdropGain,0);
  const clock=effect.uniforms.clock.value;effect.update(state,.1,levels);assert.ok(effect.uniforms.clock.value>clock,'music continues moving with Echo City off');
  effect.dispose();assert.equal(f.facade.material,echoMaterial);echoCity.dispose();assert.equal(f.facade.material,f.roof);milkdrop.texture.dispose();
});

test('route-space gradients stay registered during elevated turns and Low reduces range and spectrum uploads',()=>{
  const f=fixture(),effect=createSkylineReactions({road:f.road,profile:{skylineReactionDistance:1200,skylineReactionLowDistance:650,skylineReactionUpdateHz:20,skylineReactionLowUpdateHz:10}});
  f.road.frame.position.set(52,-12,80);f.road.frame.rotation.set(.06,.8,0,'YXZ');effect.update(state,.1,levels);
  const expected=new THREE.Matrix4().copy(f.road.frame.matrixWorld).invert();assert.deepEqual(effect.uniforms.route.value.elements,expected.elements);
  let highUploads=effect.diagnostics().spectrumUploads;
  for(let i=0;i<60;i++)effect.update(state,1/60,{...levels,spectrum:new Float32Array(16).fill(i%2)});
  highUploads=effect.diagnostics().spectrumUploads-highUploads;
  effect.setQuality(true);let lowUploads=effect.diagnostics().spectrumUploads;
  for(let i=0;i<60;i++)effect.update(state,1/60,{...levels,spectrum:new Float32Array(16).fill(i%2)});
  lowUploads=effect.diagnostics().spectrumUploads-lowUploads;
  assert.ok(highUploads>lowUploads);assert.ok(lowUploads<=10);assert.equal(effect.diagnostics().distanceRange.far,650);
  assert.equal(effect.diagnostics().low,true);effect.setQuality(false);assert.equal(effect.diagnostics().distanceRange.far,1200);
  effect.dispose();
});

test('missing scenery and invalid music never produce nonfinite uniforms',()=>{
  const effect=createSkylineReactions();effect.update({},NaN,{gate:Infinity,energy:NaN,hue:NaN,spectrum:[NaN]});
  assert.equal(effect.diagnostics().meshes,0);assert.equal(effect.diagnostics().active,false);
  for(const value of Object.values(effect.uniforms).map(node=>node.value))if(typeof value==='number')assert.ok(Number.isFinite(value));
  effect.dispose();
});
