import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import {surfaceDrivePose, resolveSurfaceDriveStep, SURFACE_VEHICLE} from './surfaceDrive.js';
import {FOLDED_ROUTE} from './foldedRoute.js';
import {createRecursiveMotif} from './recursiveMotif.js';

const close = (a, b, e = 1e-7) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('car stays planted through floor, wall, ceiling, and reverse-oriented road frames', () => {
  let wall = false, ceiling = false, worstResidual = 0, worstLift = 0, worstSuspension = 0;
  for (let i = 0; i <= 240; i++) {
    const phase = i / 240;
    for (const lateral of [-2.05, 0, 2.05]) for (const heading of [-.3, 0, .3]) {
      const pose = surfaceDrivePose(phase, lateral, heading);
      const normal = new T.Vector3(0, 1, 0).applyQuaternion(pose.quaternion);
      const forward = new T.Vector3(0, 0, -1).applyQuaternion(pose.quaternion);
      assert.ok(normal.dot(pose.supportNormal) > .99, `Up departed from surface at ${phase}`);
      assert.ok(forward.dot(pose.tangent) > .999999);
      assert.ok([...pose.position, ...pose.quaternion, pose.scale].every(Number.isFinite));
      assert.ok(pose.minimumWheelGap >= -.00001, `Tire penetrated at ${phase}: ${pose.minimumWheelGap}`);
      assert.ok(pose.minimumFloorGap >= SURFACE_VEHICLE.minimumFloorGap - .0001);
      worstResidual = Math.max(worstResidual, pose.wheelResidual);
      worstLift = Math.max(worstLift, pose.rideLift);
      worstSuspension = Math.max(worstSuspension, pose.maximumSuspensionDeflection);
      wall ||= Math.abs(normal.y) < .15;
      ceiling ||= normal.y < -.9;
    }
  }
  assert.ok(wall && ceiling, 'The car must actually drive onto a wall and upside down.');
  assert.ok(worstResidual < .06, `Suspension contact spread ${worstResidual}`);
  assert.ok(worstLift < .06, `Excessive artificial ride height ${worstLift}`);
  assert.ok(worstSuspension < .08, `Suspension cannot hide an excessively twisted road: ${worstSuspension}`);
});

test('support fit agrees across the half-size recursive road join', () => {
  const childPosition = new T.Vector3().fromArray(FOLDED_ROUTE.childPosition);
  const childQuaternion = new T.Quaternion().fromArray(FOLDED_ROUTE.childQuaternion);
  const ratio = FOLDED_ROUTE.ratio;
  for (const lateral of [-2, 0, 2]) for (const heading of [-.3, 0, .3]) {
    const before = surfaceDrivePose(1, lateral, heading), after = surfaceDrivePose(0, lateral, heading);
    const transformed = after.position.clone().multiplyScalar(ratio).applyQuaternion(childQuaternion).add(childPosition);
    assert.ok(before.position.distanceTo(transformed) < 1e-5, `Contact plane jumped ${before.position.distanceTo(transformed)}`);
    const orientation = childQuaternion.clone().multiply(after.quaternion);
    assert.ok(before.quaternion.angleTo(orientation) < 1e-5);
    close(before.scale, after.scale * ratio);
  }
});

test('the planted body follows the sideways corkscrew through wall and ceiling poses', () => {
  const poses = [0, .25, .5, .75, 1].map(fraction => surfaceDrivePose(2 * (1 - 2 ** -fraction), 0, 0));
  const up = poses.map(pose => new T.Vector3(0, 1, 0).applyQuaternion(pose.quaternion));
  const forward = poses.map(pose => new T.Vector3(0, 0, -1).applyQuaternion(pose.quaternion));
  assert.ok(Math.max(...poses.map(pose => pose.position.x)) - Math.min(...poses.map(pose => pose.position.x)) > 20,
    'The car must move sideways in 3D, rather than only rolling its camera.');
  assert.ok(Math.abs(up[1].y) < .05 && Math.abs(up[1].x) > .4, 'Quarter turn must place the car on a sideways wall.');
  assert.ok(up[2].y < -.99, 'Half turn must place the planted car on the ceiling.');
  assert.ok(Math.abs(forward[2].x) > .7, 'The ceiling section must turn laterally with the corkscrew.');
  assert.ok(Math.abs(up[3].y) < .05 && up[1].x * up[3].x < 0, 'The return corkscrew must reach the opposite wall.');
  for (const pose of poses) {
    assert.ok(pose.maximumSuspensionDeflection < .08);
    assert.ok(pose.minimumFloorGap >= SURFACE_VEHICLE.minimumFloorGap - .0001);
  }
});

test('steering and reverse preserve the full car footprint on the surface', () => {
  for (const direction of [-1, 1]) for (const steer of [-1, 1]) {
    let state = {travel: FOLDED_ROUTE.driveCycleLength * .48, lateral: 0, heading: 0};
    let contacts = 0;
    for (let i = 0; i < 600; i++) {
      const request = Math.max(-.3, Math.min(.3, state.heading + steer * direction * .01));
      state = resolveSurfaceDriveStep(state, direction * .3, {heading: request});
      contacts += Number(state.contact);
      assert.ok(state.footprint.minX >= -3.850001 && state.footprint.maxX <= 3.850001);
      assert.ok([state.travel, state.lateral, state.heading].every(Number.isFinite));
    }
    assert.ok(contacts > 0);
  }
});

test('logarithmic travel preserves nominal speed through every shrinking road level', () => {
  for (const phase of [0, .25, .5, .75, .999, 1.00001, 4.2, -2.4]) {
    const travel = phase * FOLDED_ROUTE.driveCycleLength;
    const result = resolveSurfaceDriveStep({travel, lateral: 0, heading: 0}, 1);
    close(result.travel - travel, 1);
  }
});

test('virtual axle anchors clear the actual fine and low-detail pavement triangles', () => {
  const child = new T.Vector3().fromArray(FOLDED_ROUTE.childPosition);
  for (const low of [false, true]) {
    const motif = createRecursiveMotif({low});
    const carrier = motif.collisionSurfaces().find(mesh => mesh.userData.collisionRole === 'drive-surface');
    const attribute = carrier.geometry.getAttribute('position'), indices = carrier.geometry.index;
    const triangles = [];
    for (const level of [-1, 0, 1]) {
      const scale = level === -1 ? 2 : level === 1 ? .5 : 1;
      const offset = level === -1 ? child.clone().multiplyScalar(-2) : level === 1 ? child : new T.Vector3();
      for (let i = 0; i < indices.count; i += 3) {
        const points = [0, 1, 2].map(j => new T.Vector3().fromBufferAttribute(attribute, indices.getX(i + j)).multiplyScalar(scale).add(offset));
        triangles.push(new T.Triangle(...points));
      }
    }
    const nearest = new T.Vector3(), point = new T.Vector3(), normal = new T.Vector3();
    for (let i = 0; i <= 24; i++) for (const lateral of [-2.05, 2.05]) for (const heading of [-.3, .3]) {
      const pose = surfaceDrivePose(i / 24, lateral, heading, {low});
      for (const contact of pose.wheelContacts) {
        for (const anchor of [contact.planted, contact.bodyAnchor]) {
          point.fromArray(anchor);
          let distance = Infinity, signed = 0;
          for (const triangle of triangles) {
            triangle.closestPointToPoint(point, nearest);
            const d = nearest.distanceToSquared(point);
            if (d < distance) {
              distance = d;
              triangle.getNormal(normal);
              signed = point.clone().sub(nearest).dot(normal) / pose.scale;
            }
          }
          assert.ok(signed >= .0005, `Axle anchor penetrated ${low ? 'low' : 'fine'} mesh: ${signed} at ${i / 24}`);
        }
      }
    }
    motif.dispose();
  }
});

test('the full planted body clears the rendered corkscrew pavement and its recursive neighbors', () => {
  const child = new T.Vector3(...FOLDED_ROUTE.childPosition);
  const body = new T.Box3(new T.Vector3(-.95, .15, -3), new T.Vector3(.95, 2.1, 2));
  const inverse = new T.Matrix4(), transform = new T.Matrix4(), box = new T.Box3();
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), triangle = new T.Triangle();
  for (const low of [false, true]) {
    const motif = createRecursiveMotif({low});
    for (const u of [0, .125, .25, .445, .5, .75, .855, 1]) {
      for (const lateral of [-2.05, 0, 2.05]) for (const heading of [-.3, 0, .3]) {
        const pose = surfaceDrivePose(u, lateral, heading, {low});
        inverse.compose(pose.position, pose.quaternion, new T.Vector3(pose.scale, pose.scale, pose.scale)).invert();
        for (const level of [-1, 0, 1]) {
          const scale = level === -1 ? 2 : level === 1 ? .5 : 1;
          const offset = level === -1 ? child.clone().multiplyScalar(-2) : level === 1 ? child : new T.Vector3();
          transform.makeScale(scale, scale, scale); transform.setPosition(offset); transform.premultiply(inverse);
          for (const mesh of motif.collisionSurfaces()) {
            const geometry = mesh.geometry, position = geometry.attributes.position, index = geometry.index;
            box.copy(geometry.boundingBox).applyMatrix4(transform);
            if (!box.intersectsBox(body)) continue;
            const count = index ? index.count : position.count;
            for (let i = 0; i < count; i += 3) {
              a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(transform);
              b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(transform);
              c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(transform);
              triangle.set(a, b, c);
              assert.equal(body.intersectsTriangle(triangle), false,
                `${mesh.name} clips the body: low=${low} u=${u} lateral=${lateral} heading=${heading} level=${level}`);
            }
          }
        }
      }
    }
    motif.dispose();
  }
});
