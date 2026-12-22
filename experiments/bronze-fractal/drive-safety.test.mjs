import test from 'node:test';
import assert from 'node:assert/strict';
import {DRIVE_SAFETY, carFootprint, laneCenterLimits, resolveDriveStep} from './driveSafety.js';

const epsilon = 1e-9;
function inside(result) {
  const box = result.footprint || carFootprint(result);
  assert.ok(box.minX >= -DRIVE_SAFETY.laneHalfWidth + DRIVE_SAFETY.margin - epsilon, `Left body corner ${box.minX}`);
  assert.ok(box.maxX <= DRIVE_SAFETY.laneHalfWidth - DRIVE_SAFETY.margin + epsilon, `Right body corner ${box.maxX}`);
  assert.ok(Object.values(box).every(Number.isFinite));
}

test('actual front and rear corners determine the rotated lateral footprint', () => {
  for (const heading of [-.3, -.2, 0, .2, .3]) {
    const box = carFootprint({x: 1, z: -50, heading});
    const corners = [];
    for (const x of [-DRIVE_SAFETY.carHalfWidth, DRIVE_SAFETY.carHalfWidth]) {
      for (const z of [-DRIVE_SAFETY.carFront, DRIVE_SAFETY.carBack]) {
        corners.push({x: 1 + x * Math.cos(heading) + z * Math.sin(heading),
          z: -50 - x * Math.sin(heading) + z * Math.cos(heading)});
      }
    }
    assert.ok(Math.abs(box.minX - Math.min(...corners.map(p => p.x))) < epsilon);
    assert.ok(Math.abs(box.maxX - Math.max(...corners.map(p => p.x))) < epsilon);
    assert.ok(Math.abs(box.minZ - Math.min(...corners.map(p => p.z))) < epsilon);
    assert.ok(Math.abs(box.maxZ - Math.max(...corners.map(p => p.z))) < epsilon);
  }
  assert.ok(laneCenterLimits(.3).max < 2.4, 'A center-only clamp of 2.9 lets the rotated hood leave the road.');
});

test('full throttle steering in either direction preserves every body corner', () => {
  for (const steer of [-1, 1]) for (const direction of [-1, 1]) {
    let pose = {x: 0, z: 0, heading: 0}, contacts = 0;
    for (let frame = 0; frame < 2400; frame++) {
      const request = Math.max(-.3, Math.min(.3, pose.heading + steer * direction * .01));
      const result = resolveDriveStep(pose, direction * 22 / 60, {heading: request});
      inside(result); contacts += Number(result.contact); pose = result;
    }
    assert.ok(contacts > 0, 'The test must reach an actual road edge.');
    assert.ok(Math.abs(pose.z) > 700, 'An edge contact must allow longitudinal sliding.');
  }
});

test('a long fast step cannot tunnel across either edge, forward or reverse', () => {
  for (const heading of [-.3, .3]) for (const distance of [-250, 250]) {
    const result = resolveDriveStep({x: 0, z: 300, heading}, distance);
    inside(result);
    assert.equal(result.contact, true);
    assert.ok(Math.abs(result.heading) < Math.abs(heading));
    assert.ok(Math.abs(result.forwardTravel - Math.cos(heading) * distance) < epsilon);
    // Since lateral movement is a line segment in a straight corridor, an
    // enclosed start and end also enclose every intermediate point.
    for (let step = 0; step <= 100; step++) {
      const t = step / 100;
      inside({x: result.x * t, z: 300 + (result.z - 300) * t, heading});
    }
  }
});

test('steering at the edge reserves space before the hood swings out', () => {
  for (const side of [-1, 1]) {
    const start = {x: side * 2.9, z: 0, heading: 0};
    const result = resolveDriveStep(start, 0, {heading: -side * .3});
    inside(result);
    assert.equal(result.contact, true);
    assert.ok(Math.abs(result.x) < Math.abs(start.x));
    const minX = Math.min(start.x, result.x), maxX = Math.max(start.x, result.x);
    // The safe center interval uses the whole rotation sweep, so the repaired
    // center can safely rotate through every intermediate heading.
    for (let i = 0; i <= 60; i++) inside({x: result.x, z: 0, heading: -side * .3 * i / 60});
    assert.ok(minX <= maxX);
  }
});

test('the blocked steering angle unwinds smoothly and inward steering releases it', () => {
  let pose = {x: laneCenterLimits(-.3).max, z: 0, heading: -.3};
  const contact = resolveDriveStep(pose, .2);
  inside(contact);
  assert.ok(contact.heading > -.3 && contact.heading < 0);
  assert.ok(contact.z < 0);
  pose = {...contact, heading: 0};
  const release = resolveDriveStep(pose, .2, {heading: .2});
  inside(release);
  assert.ok(release.x < pose.x);
  assert.equal(release.contact, false);
});

test('non-finite stale inputs cannot poison the driving transforms', () => {
  for (const bad of [NaN, Infinity, -Infinity]) {
    const result = resolveDriveStep({x: bad, z: bad, heading: bad}, bad, {heading: bad});
    inside(result);
    assert.ok([result.x, result.z, result.heading, result.forwardTravel, result.lateralCorrection].every(Number.isFinite));
  }
});

test('an impossible lane width rejects rather than reporting false clearance', () => {
  assert.throws(() => resolveDriveStep({heading: .3}, 1, {laneHalfWidth: .5}), RangeError);
});
