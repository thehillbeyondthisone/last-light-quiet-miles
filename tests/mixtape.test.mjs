import test from 'node:test';
import assert from 'node:assert/strict';
import {createMixtape} from '../src/z31/mixtape.js';
import {accessoryPower} from '../src/z31/state.js';

test('one sleeve survives a reload with its order, without starting the stereo',()=>{
  let raw=null;
  const storage={setItem:(_,v)=>raw=v,getItem:()=>raw};
  const a=createMixtape(storage);
  for(const id of ['local-1','night-demo','local-2'])assert.equal(a.toggle(id),true);
  assert.equal(a.first(),'local-1');
  const b=createMixtape(storage);
  assert.deepEqual(b.snapshot(),{ids:['local-1','night-demo','local-2'],current:null});
  assert.equal(b.next(true),null);
  b.reconcile(['night-demo','local-2']);
  assert.equal(b.first(),'night-demo');assert.equal(b.next(),'local-2');
  assert.equal(b.next(true),'night-demo');
  assert.equal(b.next(),'local-2');assert.equal(b.next(),null);
  assert.equal(b.next(),null);
});

test('deleting a spare or switching the stereo away cannot start a different track',()=>{
  const a=createMixtape({getItem:()=>'{',setItem:()=>{throw new Error('no space');}});
  for(const id of ['a','b','c'])a.toggle(id);
  a.first();a.next();a.remove('a');
  assert.equal(a.current,'b');assert.equal(a.next(),'c');
  assert.equal(a.toggle('c'),false);assert.equal(a.next(true),null);
  assert.equal(a.first(),'b');a.stop();assert.equal(a.next(true),null);
});

test('accessories can play with the engine off and do not depend on volume',()=>{
  const car={ignition:false,source:'tape',tape:false,muted:true};
  assert.equal(accessoryPower(car),false);car.tape=true;assert.ok(accessoryPower(car));
  car.tape=false;car.source='radio';assert.ok(accessoryPower(car));
  assert.equal(car.ignition,false);
});
