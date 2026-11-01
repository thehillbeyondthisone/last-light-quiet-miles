import test from 'node:test';
import assert from 'node:assert/strict';
import {createFrameStats} from '../src/z31/frameStats.js';

test('FPS responds to a slowdown within the short display window',()=>{
  const stats=createFrameStats();
  for(let i=0;i<120;i++)stats.add(1000/60);
  assert.equal(stats.fps,60);
  for(let i=0;i<12;i++)stats.add(50);
  assert.equal(stats.fps,20);assert.equal(stats.meanMs,50);
  assert.ok(stats.summary().sampleCount>120,'percentiles retain the longer history');
});

test('bounded history counts real stalls and rejects invalid or first-frame intervals',()=>{
  const stats=createFrameStats({capacity:8});
  for(const value of [0,-1,NaN,Infinity,undefined])assert.equal(stats.add(value),false);
  assert.equal(stats.summary(),null);
  for(let i=0;i<20;i++)stats.add(10);
  stats.add(300);
  assert.deepEqual(stats.summary(),{median:10,p95:300,sampleCount:8,windowFrames:8});
  assert.ok(stats.fps<60,'a stall belongs in the timing, rather than being capped to the simulation step');
  stats.reset();assert.equal(stats.fps,0);assert.equal(stats.meanMs,0);assert.equal(stats.summary(),null);
  for(let i=0;i<46;i++)stats.add(1000/90);
  assert.equal(stats.fps,90,'session / visibility reset must remove the earlier slowdown');
});
