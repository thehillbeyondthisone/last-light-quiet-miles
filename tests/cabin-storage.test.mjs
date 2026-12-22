import test from 'node:test';
import assert from 'node:assert/strict';
import {createCabinStorage} from '../src/z31/cabinStorage.js';
function memory(value=null){return{value,getItem(){return this.value;},setItem(key,next){this.value=next;}};}

test('item homes survive reload while hands and unsupported save fields do not',()=>{
  const disk=memory(),kit=createCabinStorage({storage:disk});
  assert.equal(kit.store('map','door-pocket').ok,true);kit.hold('map');
  assert.equal(kit.store('lighter','armrest').ok,true);
  const restored=createCabinStorage({storage:disk});
  assert.equal(restored.where('map'),'door-pocket');assert.equal(restored.where('lighter'),'armrest');
  assert.deepEqual(restored.snapshot().held,[]);
});
test('storage uses physical fit and capacity; failed moves preserve the original home',()=>{
  const kit=createCabinStorage({storage:null});
  assert.equal(kit.store('map','armrest').reason,'fit');assert.equal(kit.where('map'),'glovebox');
  kit.store('map','door-pocket');kit.store('manual','door-pocket');
  assert.equal(kit.store('freshener','door-pocket').reason,'full');assert.equal(kit.where('freshener'),'glovebox');
  assert.equal(kit.store('eightball','mirror').reason,'fit');
});
test('new keepsakes use existing paper pockets while the cassette folio stays in the glovebox',()=>{
  const disk=memory(),kit=createCabinStorage({storage:disk});
  assert.equal(kit.store('receipt','door-pocket').ok,true);assert.equal(kit.store('postcard','door-pocket').ok,true);
  assert.equal(kit.store('wallet','armrest').reason,'fit');assert.equal(kit.where('wallet'),'glovebox');
  const restored=createCabinStorage({storage:disk});assert.equal(restored.where('receipt'),'door-pocket');assert.equal(restored.where('postcard'),'door-pocket');
});
test('a hand frees a place and a displaced former occupant returns without overlapping',()=>{
  const kit=createCabinStorage({storage:null});kit.store('pipe','armrest');kit.hold('pipe');
  assert.equal(kit.store('lighter','armrest').ok,true);
  assert.equal(kit.returnHome('pipe'),'glovebox');assert.equal(kit.where('lighter'),'armrest');
  assert.deepEqual(kit.snapshot().spots.armrest.items,['lighter']);
});
test('corrupt, impossible and unwritable storage does not lose cabin items',()=>{
  for(const value of ['{',JSON.stringify({version:2,homes:{map:'door-pocket'}}),JSON.stringify({version:1,homes:{map:'mirror',lighter:'armrest',pipe:'armrest',manual:'unknown'}})]){
    const kit=createCabinStorage({storage:memory(value)});assert.equal(kit.where('map'),'glovebox');assert.equal(kit.where('manual'),'glovebox');
    assert.ok(kit.snapshot().spots.armrest.items.length<=1);
  }
  const kit=createCabinStorage({storage:{getItem(){throw new Error('denied');},setItem(){throw new Error('quota');}}});
  assert.equal(kit.store('map','door-pocket').ok,true);assert.equal(kit.where('map'),'door-pocket');
});
