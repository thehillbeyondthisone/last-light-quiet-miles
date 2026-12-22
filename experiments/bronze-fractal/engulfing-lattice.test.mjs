import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import {createEngulfingLattice} from './engulfingLattice.js';
import {recursiveFrame, RECURSION} from './recursiveSpace.js';
import {surfaceDrivePose} from './surfaceDrive.js';
import {createMengerCells} from './mengerCells.js';

const body = new T.Box3(new T.Vector3(-.95, .15, -3), new T.Vector3(.95, 2.1, 2));
function sample(effect, travel, time, lateral = 0, heading = 0, amount = 1) {
  const frame = recursiveFrame(travel), carPose = surfaceDrivePose(frame.u, lateral, heading);
  effect.update({time, travel, amount, frame, carPose});
  return new T.Matrix4().compose(carPose.position.clone().multiplyScalar(frame.normalizationScale),
    carPose.quaternion, new T.Vector3().setScalar(carPose.scale * frame.normalizationScale)).invert();
}

test('folding Menger volumes clear the complete steered body on floor, wall, ceiling and recursive joins', () => {
  const effect = createEngulfingLattice(new T.Scene()), instance = new T.Matrix4(), local = new T.Matrix4();
  const bounds = new T.Box3(); let parted = 0;
  try {
    for (const phase of [-.000001, 0, .125, .25, .5, .75, .999999, 1.000001, 3.1]) {
      for (const time of [3, 8, 16]) for (const side of [-1, 0, 1]) {
        const inverse = sample(effect, phase * RECURSION.cycleLength, time, side * 2.2, side * .3);
        for (const mesh of effect.collisionSurfaces()) for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, instance); local.multiplyMatrices(inverse, mesh.matrixWorld).multiply(instance);
          bounds.copy(mesh.geometry.boundingBox).applyMatrix4(local);
          assert.equal(bounds.intersectsBox(body), false, `A folded fractal cell clips the car at ${phase}, ${time}, ${side}`);
        }
        const d = effect.diagnostics(); parted += d.partedCells;
        assert.ok(d.cells >= 2000 && d.cells <= 2800); assert.equal(d.draws, 1);
        assert.ok(d.chunks >= 5); assert.equal(d.cells, d.chunks * 400); assert.ok(d.curlRadians > Math.PI * 1.5);
        assert.equal(d.tubes, false); assert.ok(d.nearBodyCells > 5);
        assert.equal(effect.collisionSurfaces()[0].geometry.type, 'BoxGeometry');
      }
    }
    assert.ok(parted > 0, 'The original fractal cells must part around the body');
  } finally {effect.dispose();}
});

test('swells animate around a parked car, freeze exactly, and restore the same shape when seeking back', () => {
  const effect = createEngulfingLattice(new T.Scene());
  const matrices = () => effect.collisionSurfaces().flatMap(mesh => Array.from(mesh.instanceMatrix.array));
  try {
    sample(effect, 20, 8); const before = matrices();
    sample(effect, 20, 8); assert.deepEqual(matrices(), before);
    sample(effect, 20, 10); assert.notDeepEqual(matrices(), before);
    sample(effect, 20, 8); assert.deepEqual(matrices(), before);
    effect.setMode(0); sample(effect, 20, 8); assert.equal(effect.collisionSurfaces().length, 0);
    effect.setMode(3); sample(effect, 20, 8, 0, 0, 0); assert.equal(effect.collisionSurfaces().length, 0);
  } finally {effect.dispose();}
});

test('mobile keeps the tight enclosure in a bounded coarse pool', () => {
  const effect = createEngulfingLattice(new T.Scene(), {low: true});
  try {
    sample(effect, 40, 8);
    const d = effect.diagnostics(); assert.ok(d.cells >= 40 && d.cells <= 100);
    assert.equal(d.draws, 1); assert.equal(d.extraPasses, 0); assert.ok(d.nearBodyCells > 0);
    assert.equal(d.bodyPocket.max[1], 2.35); assert.equal(d.recursionDepth, 1);
  } finally {effect.dispose();}
});

test('the close folds retain the same recursive cavities as the bronze structures', () => {
  assert.equal(createMengerCells(1).length, 20);
  const cells = createMengerCells(2); assert.equal(cells.length, 400);
  for (const cell of cells) {
    const indices = cell.slice(0, 3).map(v => Math.round((v + .5) * 9 - .5));
    for (const divisor of [1, 3]) {
      const digits = indices.map(v => Math.floor(v / divisor) % 3 - 1);
      assert.ok(digits.filter(v => v === 0).length <= 1, 'Both scales preserve the open central cross');
    }
  }
});
