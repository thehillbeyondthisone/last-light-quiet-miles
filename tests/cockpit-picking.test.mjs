import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {selectCockpitHit} from '../src/z31/cockpitPicking.js';

const hit=(action,held=false)=>({object:Object.assign(new THREE.Object3D(),{userData:{action,heldGloveboxItem:held}})});
test('dashboard switches remain clickable through a held pipe',()=>{
  const pipe=hit('gb.pipe',true),lights=hit('lights');
  assert.equal(selectCockpitHit([pipe,lights]),lights);
});
test('tray item wins over the stow plane and held props',()=>{
  const lighter=hit('gb.lighter',true),tray=hit('gb.tray'),map=hit('gb.map');
  assert.equal(selectCockpitHit([lighter,tray,map]),map);
});
test('held prop remains usable where no cabin control is under it',()=>{
  const pipe=hit('gb.pipe',true);assert.equal(selectCockpitHit([pipe,hit('gb.tray')]),pipe);
});
test('hidden head units cannot intercept a cabin click',()=>{
  const inactive=hit('tape'),parent=new THREE.Group();parent.visible=false;parent.add(inactive.object);
  const glovebox=hit('glovebox');assert.equal(selectCockpitHit([inactive,glovebox]),glovebox);
  assert.equal(selectCockpitHit([inactive]),undefined);
});
