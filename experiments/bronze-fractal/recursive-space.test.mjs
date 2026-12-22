import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three/webgpu';
import {recursiveFrame, RECURSION} from './recursiveSpace.js';
import {FOLDED_ROUTE, sampleFoldedRoute} from './foldedRoute.js';
import {surfaceDrivePose} from './surfaceDrive.js';
const close = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);

test('all curved highway copies join their exact half-size continuation', () => {
  const fixedPoint = new T.Vector3(...FOLDED_ROUTE.childPosition).multiplyScalar(2);
  for (const travel of [-740, -62.4, -.00001, 0, 22, 276.46, 1000, 1000000]) {
    const frame = recursiveFrame(travel);
    assert.equal(frame.copies.length, 10);
    assert.equal(new Set(frame.copies.map(copy => copy.slot)).size, 10);
    frame.joins.forEach(join => join.parentExit.forEach((value, axis) => close(value, join.childEntry[axis])));
    for (let i = 1; i < frame.copies.length; i++) close(frame.copies[i].scale / frame.copies[i - 1].scale, .5);
    const far = frame.copies.at(-1);
    close(new T.Vector3(far.x, far.y, far.z).distanceTo(fixedPoint), fixedPoint.length() * 2 ** -RECURSION.last);
  }
});

function cameraSpace(frame, copy, point) {
  const pose = surfaceDrivePose(frame.u, 0, 0);
  const world = point.clone().multiplyScalar(copy.scale).applyQuaternion(new T.Quaternion(...copy.quaternion)).add(new T.Vector3(copy.x, copy.y, copy.z)).multiplyScalar(frame.normalizationScale);
  const inverse = new T.Matrix4().compose(pose.position.clone().multiplyScalar(frame.normalizationScale), pose.quaternion, new T.Vector3(1, 1, 1)).invert();
  return world.applyMatrix4(inverse);
}

test('rebasing a curved loop preserves what the seated camera sees, forward and reverse', () => {
  for (const level of [-12, -1, 0, 1, 12, 1000]) {
    const before = recursiveFrame(level * RECURSION.cycleLength - .000001);
    const after = recursiveFrame(level * RECURSION.cycleLength + .000001);
    const matching = before.copies.filter(copy => after.copies.some(next => next.logicalDepth === copy.logicalDepth));
    assert.equal(matching.length, 9);
    matching.forEach(copy => {
      const next = after.copies.find(value => value.logicalDepth === copy.logicalDepth);
      assert.equal(copy.slot, next.slot);
      for (const point of [new T.Vector3(), new T.Vector3(3, 2, -10)]) {
        assert.ok(cameraSpace(before, copy, point).distanceTo(cameraSpace(after, next, point)) < .00002);
      }
    });
  }
});

test('normalizing a shrinking curved road preserves the car-sized road width and physical speed', () => {
  for (let i = -200; i <= 200; i++) {
    const frame = recursiveFrame(i * 2.91), sample = sampleFoldedRoute(frame.u);
    close(sample.widthScale, frame.widthScale);
    close(4.1 * sample.widthScale * frame.normalizationScale, 4.1);
    assert.ok(frame.u >= 0 && frame.u < 1);
  }
  close(RECURSION.cycleLength, 2 * FOLDED_ROUTE.length * Math.LN2);
});
