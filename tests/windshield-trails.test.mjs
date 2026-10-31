import test from 'node:test';
import assert from 'node:assert/strict';
import {createWindshieldTrailField} from '../src/z31/windshieldTrails.js';
import {createWindshieldDrops} from '../src/z31/windshieldDrops.js';

const wetGlass = {wetnessAt: () => .8};
const peak = field => field.heights.reduce((maximum, value) => Math.max(maximum, value), 0);

test('running water leaves a narrow persistent height and normal field that evaporates gradually', () => {
  const field = createWindshieldTrailField();
  assert.equal(field.update(1 / 30, wetGlass), false, 'an empty history skips upload');
  assert.equal(field.depositSegment(0, .02, 0, -.02, .003), true);
  assert.equal(field.update(1 / 30, wetGlass), true);
  const deposited = peak(field), active = field.diagnostics().activeCells;
  assert.ok(deposited > .05 && active > 4 && active < 100, 'water is visible and confined to a narrow path');
  assert.ok(field.pixels.some((value, i) => i % 4 < 2 && value !== 128), 'edges encode refractive gradients');
  assert.ok(field.sample(0, 0) > 0);
  assert.equal(field.sample(.02, 0), 0, 'water remains local to the run');
  for (let i = 0; i < 30; i++) field.update(1 / 30, wetGlass);
  assert.ok(peak(field) < deposited && peak(field) > deposited * .7, 'trail survives after the bead has moved');
});

test('wipers remove only trails within locally cleared glass', () => {
  const field = createWindshieldTrailField();
  field.depositSegment(-.4, .02, -.4, -.02, .003);
  field.depositSegment(.4, .02, .4, -.02, .003);
  field.update(0, wetGlass);
  assert.ok(field.sample(-.4, 0) > 0 && field.sample(.4, 0) > 0);
  field.update(1 / 30, {wetnessAt: x => x < 0 ? .02 : .8});
  assert.equal(field.sample(-.4, 0), 0);
  assert.ok(field.sample(.4, 0) > 0);
  assert.ok(field.diagnostics().wipedCells > 0);
  field.update(.1, {wetnessAt: () => 0});
  assert.ok(field.pixels.every((value, i) => i % 4 < 2 ? value === 128 : value === 0), 'empty field has no residual distortion');
});

test('teleports and invalid data cannot create pane-wide trails or unbounded storage', () => {
  const field = createWindshieldTrailField();
  for (const values of [[-.6, .2, .6, -.2, .003], [0, 0, 0, 0, .003], [NaN, 0, 0, .01, .003], [0, 0, 0, .01, Infinity]]) {
    assert.equal(field.depositSegment(...values), false);
  }
  assert.equal(field.diagnostics().activeCells, 0);
  assert.equal(field.diagnostics().rejectedSegments, 4);
  field.depositSegment(.02, .02, .02, -.02, .003, Infinity);
  field.update(NaN, wetGlass);
  assert.ok(field.heights.every(Number.isFinite));
  assert.equal(field.pixels.length, 384 * 160 * 4);
  const bounded = createWindshieldTrailField({width: 1e9, height: 1e9});
  assert.ok(bounded.pixels.length <= 768 * 384 * 4);
});

test('drop callbacks describe wet running motion without respawn or merge teleport paths', () => {
  const water = createWindshieldDrops({count: 1, random: () => .5}), paths = [];
  Object.assign(water.drops[0], {x: 0, y: .1, r: .003, visible: 1});
  for (let i = 0; i < 10; i++) water.update({rain: true}, 1 / 30, wetGlass, (...path) => paths.push(path));
  assert.ok(paths.length > 5);
  assert.ok(paths.every(([x0, y0, x1, y1, radius, strength]) =>
    Math.hypot(x1 - x0, y1 - y0) < .01 && y1 < y0 && radius > 0 && strength > 0));
  paths.length = 0;
  Object.assign(water.drops[0], {r: 0, visible: 0, delay: 0, x: -.6, y: .2, vx: 0, vy: 0});
  water.update({rain: true}, 1 / 30, wetGlass, (...path) => paths.push(path));
  assert.equal(water.diagnostics().respawns, 1);
  assert.equal(paths.length, 0, 'new random position is never joined to an old position');
  Object.assign(water.drops[0], {r: .003, visible: 1});
  water.update({rain: false}, 1 / 30, {wetnessAt: () => .02}, (...path) => paths.push(path));
  assert.equal(paths.length, 0, 'a swept bead does not paint fresh water behind the blade');
  const merging = createWindshieldDrops({count: 2, random: () => .5});
  for (const bead of merging.drops) Object.assign(bead, {r: .003, visible: 1});
  merging.update({rain: false}, 0, wetGlass, (...path) => paths.push(path));
  assert.equal(merging.diagnostics().merges, 1);
  assert.equal(paths.length, 0, 'coalescence with no motion emits no path');
});

test('redistributed smear persists behind a stationary blade and a later signed stroke removes its ridge',()=>{
  const field=createWindshieldTrailField(),angle=.2,radius=.34,pivotX=-.335;
  const x=pivotX-Math.sin(angle)*radius,y=-.277+Math.cos(angle)*radius;
  field.depositSegment(x,y-.009,x,y+.009,.003,1);
  field.update(0);
  assert.ok(field.sample(x,y)>0);
  field.clearSweep({pivotX,fromAngle:.1,toAngle:.3});
  field.depositSmear(x,y-.009,x,y+.009,.002,.2);
  field.update(1/30);
  assert.equal(field.sample(x,y),0);
  assert.ok(field.diagnostics().smearCells>0,'thin residue is independent of the cleared wetness history');
  for(let i=0;i<10;i++)field.update(1/30);
  assert.ok(field.diagnostics().smearCells>0,'stopping a blade does not keep erasing the residue');
  assert.ok(field.pixels.some((v,i)=>i%4===2&&v>0),'blue carries film roughness');
});

test('wiper bead pickup and injection transfer physical bead volumes through the bounded pool',()=>{
  const water=createWindshieldDrops({count:100,random:()=>.5});
  for(const b of water.drops){b.r=0;b.visible=0;}
  const b=water.drops[0],r=.002,pivotX=-.335,angle=.2;
  Object.assign(b,{r,visible:1,x:pivotX-Math.sin(angle)*.3,y:-.277+Math.cos(angle)*.3});
  const before=4*Math.PI/3*r**3,pickup=water.collectSweep({pivotX,fromAngle:.1,toAngle:.3});
  assert.ok(Math.abs(pickup.reduce((a,v)=>a+v,0)+4*Math.PI/3*b.r**3-before)<1e-14);
  assert.equal(water.addWaterBead(-.4,.1,.0015,-.01,0),true);
  assert.equal(water.diagnostics().wiperBeads,1);
  assert.ok(water.drops.some(b=>b.source===1&&b.visible===1&&b.r===.0015));
});
