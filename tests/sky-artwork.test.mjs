import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {sampleSkyArtwork} from '../src/z31/skyArtwork.js';
import {createSkyRibbons} from '../src/z31/skyRibbons.js';
import {performanceProfile,applyDevicePerformanceDefaults} from '../src/platform/performanceProfile.js';

test('one arrival has quiet edges, soft hints and a short clear interval',()=>{
  let clearSeconds=0;
  for(let time=0;time<90;time+=.1){
    const {reveal,clarity}=sampleSkyArtwork(time);
    assert.ok(reveal>=0&&reveal<=1&&clarity>=0&&clarity<=1);
    assert.ok(clarity<=reveal);
    if(clarity>.999)clearSeconds+=.1;
  }
  assert.ok(clearSeconds>=3.9&&clearSeconds<=4.3);
  assert.equal(sampleSkyArtwork(5).reveal,0);
  assert.ok(sampleSkyArtwork(25).reveal>0);assert.equal(sampleSkyArtwork(25).clarity,0);
  assert.equal(sampleSkyArtwork(50).clarity,1);
  assert.equal(sampleSkyArtwork(80).reveal,0);
  assert.deepEqual(sampleSkyArtwork(90),sampleSkyArtwork(0));
  for(const clock of [NaN,Infinity,-10])assert.equal(sampleSkyArtwork(clock).reveal,0);
});

test('artwork follows the shared clock, pause, cover, reduced effects and off',()=>{
  const settings={values:{dmtMode:true,dmtEvolution:'hold',dmtIntensity:1}},atlas=new THREE.Texture();
  const sky=createSkyRibbons({road:{frame:new THREE.Group()},settings,artworkTexture:atlas});
  for(let i=0;i<500;i++)sky.update({heading:.8},.1);
  assert.equal(sky.diagnostics().artwork.clarity,1);assert.equal(sky.diagnostics().artwork.active,true);
  sky.update({heading:1.4},0);assert.equal(sky.diagnostics().artwork.heading,.8,'steering cannot drag an appearance across the sky');
  const phase={...sky.diagnostics().artwork};
  for(let i=0;i<20;i++)sky.update({},.1,{},true);
  assert.deepEqual(sky.diagnostics().artwork,phase);
  sky.setQuality(true);assert.equal(sky.diagnostics().artwork.active,false);
  sky.setQuality(false);
  for(let i=0;i<60;i++)sky.update({roadCovered:true},.1);
  assert.equal(sky.diagnostics().artwork.active,false);
  settings.values.dmtMode=false;
  for(let i=0;i<100;i++)sky.update({},.1);
  assert.equal(sky.diagnostics().dmtAmount,0);assert.equal(sky.diagnostics().artwork.active,false);
  let atlasDisposals=0;atlas.addEventListener('dispose',()=>atlasDisposals++);
  sky.dispose();sky.dispose();assert.equal(atlasDisposals,0,'borrowed texture remains owned by its caller');atlas.dispose();
});

test('disabled device profile keeps the painting out of the material and diagnostics',()=>{
  const sky=createSkyRibbons({road:{frame:new THREE.Group()},profile:{skyArtwork:false},artworkTexture:new THREE.Texture()});
  assert.equal(sky.diagnostics().artwork.status,'disabled');assert.equal(sky.uniforms.artworkReady.value,0);sky.dispose();
});

test('touch-capable desktop keeps artwork while phone and tablet budgets omit it',()=>{
  const savedProfile={...performanceProfile},savedWindow=globalThis.window;
  const savedNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const device=(width,coarse,ua='Chrome Windows')=>{
    globalThis.window={innerWidth:width,matchMedia:query=>({matches:query.includes('max-width')?width<=768:coarse})};
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{maxTouchPoints:9,userAgent:ua,platform:'Win32'}});
    Object.assign(performanceProfile,savedProfile);applyDevicePerformanceDefaults();return performanceProfile.skyArtwork;
  };
  try{
    assert.equal(device(1440,false),true);
    assert.equal(device(390,true,'Chrome Android'),false);
    assert.equal(device(1024,true,'Chrome Android'),false);
  }finally{
    Object.assign(performanceProfile,savedProfile);
    if(savedWindow===undefined)delete globalThis.window;else globalThis.window=savedWindow;
    if(savedNavigator)Object.defineProperty(globalThis,'navigator',savedNavigator);else delete globalThis.navigator;
  }
});
