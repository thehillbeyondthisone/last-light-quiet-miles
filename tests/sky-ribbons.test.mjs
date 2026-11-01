import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createSkyRibbons,createSkyRibbonGeometry} from '../src/z31/skyRibbons.js';

function harness(){
  const frame=new THREE.Group(),settings={values:{skyRibbons:true,reactive:true,milkdrop:true,intensity:1.5}};
  const echoCity={timeline:{enabled:true,time:2,events:[{x:20,z:-80,born:0,strength:1}]}};
  const milkdrop={texture:new THREE.Texture(),uniforms:{gate:{value:1}}};
  const sky=createSkyRibbons({road:{frame},settings,echoCity,milkdrop});
  return {sky,frame,settings,echoCity};
}
const sound={gate:1,bass:.8,mid:.5,high:.3};

test('sparse sky geometry clears every road deck and uses one bounded draw',()=>{
  const geometry=createSkyRibbonGeometry(),p=geometry.attributes.position;
  for(let i=0;i<p.count;i++)assert.ok(p.getY(i)>60,'ribbons remain far above the 12 m elevated road');
  assert.equal(geometry.index.count/3,3072);
  for(const value of geometry.index.array)assert.ok(value<p.count);
  geometry.dispose();
});

test('music transport gates sky response while manual Echo remains available',()=>{
  const {sky,settings,echoCity}=harness();
  for(let i=0;i<60;i++)sky.update({ignition:true,tape:true},1/60,sound);
  assert.ok(sky.diagnostics().energy[0]>.4);assert.equal(sky.diagnostics().milkdropActive,true);
  for(const state of [{muted:true},{volume:0},{ignition:false},{source:'tape',tape:false}]){
    sky.update(state,.1,sound);assert.equal(sky.diagnostics().musicActive,false);assert.equal(sky.diagnostics().milkdropActive,false);
    assert.equal(sky.diagnostics().echoActive,true);
  }
  settings.values.reactive=false;sky.update({},.1,sound);assert.equal(sky.diagnostics().musicActive,false);
  settings.values.reactive=true;sky.update({},.1,{gate:1});assert.equal(sky.diagnostics().musicActive,false,'a stale gate alone is silent');
  echoCity.timeline.enabled=false;sky.update({},.1,sound);assert.equal(sky.diagnostics().echoActive,false);
  sky.dispose();
});

test('sky stays registered to the route, respects cover and quality, and releases its own resources',()=>{
  const {sky,frame,settings}=harness(),original=sky.mesh.geometry.attributes.position.array.slice();
  const texture=sky.mesh.material.colorNode;
  frame.position.set(-400,-12,600);frame.rotation.y=1.2;
  sky.update({x:400,z:-600,heading:1.2},.1,sound);
  assert.equal(sky.root.parent,frame);assert.deepEqual(sky.mesh.geometry.attributes.position.array,original);
  assert.equal(sky.root.userData.collisionHeightIgnore,true);
  for(let i=0;i<50;i++)sky.update({roadCovered:true},.1,sound);
  assert.equal(sky.diagnostics().active,false);
  sky.setQuality(true);sky.update({},.1,sound);assert.equal(sky.diagnostics().distance,950);
  assert.equal(sky.mesh.material.colorNode,texture,'quality changes reuse the material graph');
  settings.values.skyRibbons=false;sky.update({},.1,sound);assert.equal(sky.root.visible,false);
  settings.values.skyRibbons=true;settings.values.skyRibbonIntensity=0;sky.update({},.1,sound);assert.equal(sky.root.visible,false);
  let disposed=0;sky.mesh.geometry.addEventListener('dispose',()=>disposed++);
  sky.dispose();sky.dispose();assert.equal(disposed,1);assert.equal(sky.root.parent,null);
});

test('sky uploads its loaded optional painting before presentation and ignores uploads after disposal',async()=>{
  const frame=new THREE.Group(),texture=new THREE.Texture();
  const sky=createSkyRibbons({road:{frame},artworkTexture:texture});
  const uploaded=[];
  await sky.ready;
  await sky.prepareTextures({initTexture:value=>uploaded.push(value)});
  assert.deepEqual(uploaded,[texture]);
  sky.dispose();
  await sky.prepareTextures({initTexture:value=>uploaded.push(value)});
  assert.equal(uploaded.length,1);
  texture.dispose();
});
