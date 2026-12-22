import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three/webgpu';
import {FOLDED_ROUTE, routePoint, sampleFoldedRoute, sampleExtendedFoldedRoute} from './foldedRoute.js';

const close = (a, b, epsilon = 1e-7) => assert.ok(Math.abs(a - b) < epsilon, `${a} != ${b}`);
const closeVector = (a, b, epsilon = 1e-7) => assert.ok(a.distanceTo(b) < epsilon, `${a.toArray()} != ${b.toArray()}`);
const child = new T.Vector3(...FOLDED_ROUTE.childPosition);

test('the drivable road starts flat and curls completely into its half-size child', () => {
  const start = sampleFoldedRoute(0), end = sampleFoldedRoute(1);
  closeVector(start.position, new T.Vector3());
  closeVector(start.tangent, new T.Vector3(0, 0, -1));
  closeVector(start.normal, new T.Vector3(0, 1, 0));
  closeVector(end.position, child);
  closeVector(end.tangent, start.tangent);
  closeVector(end.normal, start.normal);
  close(end.widthScale, .5);
  close(end.pitchAngle, Math.PI * 2);
  assert.ok(FOLDED_ROUTE.length > 160 && FOLDED_ROUTE.length < 230);
  assert.ok(child.y > 15, 'The child entrance must rise into the actual three-dimensional curl.');
});

test('every road frame is finite, unit length, perpendicular and right handed', () => {
  for (let i = 0; i <= 1000; i++) {
    const frame = sampleFoldedRoute(i / 1000);
    for (const vector of [frame.position, frame.normal, frame.right, frame.tangent]) assert.ok(vector.toArray().every(Number.isFinite));
    for (const vector of [frame.normal, frame.right, frame.tangent]) close(vector.length(), 1);
    close(frame.normal.dot(frame.right), 0);
    close(frame.normal.dot(frame.tangent), 0);
    close(frame.right.dot(frame.tangent), 0);
    closeVector(new T.Vector3().crossVectors(frame.right, frame.normal), frame.tangent.clone().negate());
    closeVector(new T.Vector3(0, 1, 0).applyQuaternion(frame.quaternion), frame.normal);
    closeVector(new T.Vector3(0, 0, -1).applyQuaternion(frame.quaternion), frame.tangent);
  }
});

test('normalized u advances by physical arc length and respects the curvature budget', () => {
  const du = .00001;
  for (let i = 1; i < 100; i++) {
    const u = i / 100, frame = sampleFoldedRoute(u);
    const before = sampleExtendedFoldedRoute(u - du), after = sampleExtendedFoldedRoute(u + du);
    const derivative = after.position.clone().sub(before.position).divideScalar(2 * du * FOLDED_ROUTE.length);
    close(derivative.length(), 1, 1e-7);
    closeVector(derivative, frame.tangent, 1e-7);
    const curvature = after.tangent.distanceTo(before.tangent) / (2 * du * FOLDED_ROUTE.length);
    close(curvature, frame.curvature, 1e-7);
    const normalizedRadius = 1 / (curvature * frame.widthScale);
    close(normalizedRadius, 55, .00001);
  }
});

test('wall and ceiling portions rotate the actual surface normal, not merely decorations', () => {
  const atRawTurn = turn => sampleFoldedRoute(2 * (1 - 2 ** -turn));
  const wall = atRawTurn(.25), ceiling = atRawTurn(.5), otherWall = atRawTurn(.75);
  assert.ok(wall.tangent.y > .79 && Math.abs(wall.normal.y) < 1e-8);
  assert.ok(ceiling.normal.y < -.999 && Math.abs(ceiling.tangent.y) < 1e-8);
  assert.ok(otherWall.tangent.y < -.79 && Math.abs(otherWall.normal.y) < 1e-8);
  assert.ok(Math.abs(otherWall.bankAngle) > 3);
  assert.ok(wall.position.y > 25 && ceiling.position.y > 58);
});

test('the highway bends sideways and completes a continuous full corkscrew', () => {
  const frames = Array.from({length: 241}, (_, i) => sampleFoldedRoute(i / 240));
  const xs = frames.map(frame => frame.position.x);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 10, 'Sideways motion must belong to the actual centreline.');
  assert.ok(frames.some(frame => Math.abs(frame.tangent.x) > .7));
  close(FOLDED_ROUTE.corkscrewAxis[0], .8);
  close(FOLDED_ROUTE.corkscrewAxis[2], .6);
  assert.ok(frames.some(frame => Math.abs(frame.right.y) > .5));
  close(frames[0].bankAngle, 0);
  close(frames.at(-1).bankAngle, Math.PI * 2);
  assert.ok(frames.some(frame => frame.bankAngle > Math.PI));
  assert.ok(frames.some(frame => frame.normal.y < -.99), 'The corkscrew must still include an actual inverted ceiling.');
});

test('the parent and smaller child road share position, normal, tangent and width across the seam', () => {
  for (const childU of [0, .00001, .02, .5, .98]) {
    const local = sampleExtendedFoldedRoute(childU);
    const continued = sampleExtendedFoldedRoute(1 + .5 * childU);
    closeVector(continued.position, local.position.clone().multiplyScalar(.5).add(child));
    closeVector(continued.tangent, local.tangent);
    closeVector(continued.normal, local.normal);
    closeVector(continued.right, local.right);
    close(continued.widthScale, local.widthScale * .5);
    close(continued.curvature, local.curvature * 2);
    closeVector(routePoint(1 + .5 * childU, 4.1, .15), routePoint(childU, 4.1, .15).multiplyScalar(.5).add(child));
  }
  const epsilon = .00001;
  const firstNormalDerivative = sampleExtendedFoldedRoute(epsilon).normal.clone().sub(sampleExtendedFoldedRoute(-epsilon).normal).divideScalar(2 * epsilon * FOLDED_ROUTE.length);
  const seamNormalDerivative = sampleExtendedFoldedRoute(1 + epsilon).normal.clone().sub(sampleExtendedFoldedRoute(1 - epsilon).normal).divideScalar(2 * epsilon * FOLDED_ROUTE.length);
  closeVector(seamNormalDerivative, firstNormalDerivative.multiplyScalar(2), 1e-6);
});

test('wheel probes extend smoothly into parents and children with constant physical offsets', () => {
  for (const u of [-.03, -.005, 0, .995, 1, 1.03]) {
    const frame = sampleExtendedFoldedRoute(u);
    close(routePoint(u, .95).distanceTo(frame.position), .95 * frame.widthScale);
    close(routePoint(u, 0, 2.1).distanceTo(frame.position), 2.1 * frame.widthScale);
    assert.ok(routePoint(u, -.95, .15).toArray().every(Number.isFinite));
  }
  assert.throws(() => sampleExtendedFoldedRoute(2), RangeError);
});

test('logarithmic drive phase preserves speed in car-sized metres across the child seam', () => {
  const step = .000001;
  for (const phase of [-.01, 0, .25, .75, .99999, 1, 1.01]) {
    const a = sampleExtendedFoldedRoute(2 * (1 - 2 ** (-(phase - step))));
    const b = sampleExtendedFoldedRoute(2 * (1 - 2 ** (-(phase + step))));
    const centerScale = 2 ** -phase;
    const carSizedSpeed = b.position.distanceTo(a.position) / (centerScale * 2 * step);
    close(carSizedSpeed, FOLDED_ROUTE.driveCycleLength, .000001);
  }
});
