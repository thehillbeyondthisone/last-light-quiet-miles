import * as T from 'three/webgpu';
import {resolveDriveStep, carFootprint, DRIVE_SAFETY} from './driveSafety.js';
import {FOLDED_ROUTE, sampleFoldedRoute, sampleExtendedFoldedRoute} from './foldedRoute.js';

// The authored cockpit has no separate exterior tires. Its ground datum is
// y=0, beneath the carpet at y=.065. These virtual axle contacts define the
// support plane without changing any authored cabin geometry.
export const SURFACE_VEHICLE = Object.freeze({
  trackHalfWidth: .68, frontAxle: 1.4, rearAxle: 1.15,
  floorHalfWidth: .86, floorFront: 2.4, floorRear: 1.9,
  // Contact is resolved against the exact sampled pavement triangles, so only
  // a millimetre of numerical skin is needed rather than a floating offset.
  floorHeight: .065, minimumFloorGap: .008, tireSkin: .001,
});
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Road-local steering resolution, including the full yawed body sweep. */
export function resolveSurfaceDriveStep(state = {}, signedDistance = 0, options = {}) {
  const travel = finite(state.travel);
  const distance = finite(signedDistance);
  const safe = resolveDriveStep({x: finite(state.lateral), z: 0, heading: finite(state.heading)}, distance, options);
  // Travel uses logarithmic drive metres, not the shrinking segment's arc
  // metres. The route converts it to u=2*(1-2^-phase); this integrates local
  // speed exactly and avoids a partial-step hitch at a child boundary.
  const forwardDistance = safe.forwardTravel;
  return {
    lateral: safe.x, heading: safe.heading, travel: travel + forwardDistance,
    contact: safe.contact, lateralCorrection: safe.lateralCorrection,
    forwardTravel: forwardDistance, footprint: safe.footprint,
  };
}

/**
 * Fit one rigid car to four road contacts. Its up direction is the fitted road
 * normal, not global Y, so the same support works on a wall or upside down.
 * Every support query samples the neighboring recursive segment analytically;
 * wheelbase samples therefore remain continuous at a level boundary.
 */
export function surfaceDrivePose(phase = 0, lateral = 0, heading = 0, {low = false} = {}) {
  phase = clamp(finite(phase), 0, 1);
  heading = clamp(finite(heading), -DRIVE_SAFETY.maxHeading, DRIVE_SAFETY.maxHeading);
  lateral = resolveDriveStep({x: finite(lateral), heading}, 0).x;
  const base = sampleFoldedRoute(phase), scale = base.widthScale;
  const c = Math.cos(heading), s = Math.sin(heading), length = FOLDED_ROUTE.length;
  const rows = low ? 192 : 320, rowCache = new Map();
  const childPosition = new T.Vector3().fromArray(FOLDED_ROUTE.childPosition);
  const triangle = new T.Triangle(), closest = new T.Vector3(), triangleNormal = new T.Vector3();
  // Only the adjacent mesh rows are needed. Cached rows share the exact
  // vertices used by recursiveMotif, including its bank and child seam.
  function meshSupport(point, expectedU) {
    const level = expectedU < 0 ? -1 : expectedU > 1 ? 1 : 0;
    const levelScale = level < 0 ? 2 : level > 0 ? .5 : 1;
    const localU = level < 0 ? 1 + expectedU * .5 : level > 0 ? (expectedU - 1) * 2 : expectedU;
    const offset = level < 0 ? childPosition.clone().multiplyScalar(-2) : level > 0 ? childPosition : new T.Vector3();
    const firstRow = Math.min(rows - 1, Math.max(0, Math.floor(localU * rows)));
    function vertices(index) {
      const key = `${level}:${index}`;
      if (!rowCache.has(key)) {
        const row = sampleFoldedRoute(index / rows);
        rowCache.set(key, [-FOLDED_ROUTE.halfWidth, 0, FOLDED_ROUTE.halfWidth].map(x =>
          row.position.clone().addScaledVector(row.right, x * row.widthScale).multiplyScalar(levelScale).add(offset)));
      }
      return rowCache.get(key);
    }
    let minimum = Infinity, result = null;
    for (let row = Math.max(0, firstRow - 1); row <= Math.min(rows - 1, firstRow + 1); row++) {
      const a = vertices(row), b = vertices(row + 1);
      for (let column = 0; column < 2; column++) {
        for (const points of [[a[column], a[column + 1], b[column]], [a[column + 1], b[column + 1], b[column]]]) {
          triangle.set(...points); triangle.closestPointToPoint(point, closest);
          const distance = closest.distanceToSquared(point);
          if (distance < minimum) {
            minimum = distance; triangle.getNormal(triangleNormal);
            result = {position: closest.clone(), normal: triangleNormal.clone()};
          }
        }
      }
    }
    return result;
  }
  function support(x, z) {
    const across = x * c + z * s, along = -x * s + z * c;
    const row = sampleExtendedFoldedRoute(phase - along * scale / length);
    const position = row.position.clone().addScaledVector(row.right, lateral * row.widthScale + across * scale);
    const contact = meshSupport(position, row.u);
    return {...contact, x, z, phase: row.u};
  }
  const v = SURFACE_VEHICLE;
  const contacts = [
    support(-v.trackHalfWidth, -v.frontAxle), support(v.trackHalfWidth, -v.frontAxle),
    support(-v.trackHalfWidth, v.rearAxle), support(v.trackHalfWidth, v.rearAxle),
  ];
  const front = contacts[0].position.clone().add(contacts[1].position).multiplyScalar(.5);
  const rear = contacts[2].position.clone().add(contacts[3].position).multiplyScalar(.5);
  const left = contacts[0].position.clone().add(contacts[2].position).multiplyScalar(.5);
  const rightPoint = contacts[1].position.clone().add(contacts[3].position).multiplyScalar(.5);
  const forward = front.clone().sub(rear).normalize();
  const across = rightPoint.clone().sub(left).normalize();
  const up = new T.Vector3().crossVectors(across, forward).normalize();
  if (up.dot(base.normal) < 0) up.negate();
  const right = new T.Vector3().crossVectors(forward, up).normalize();
  forward.crossVectors(up, right).normalize();
  const quaternion = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(right, up, forward.clone().negate()));
  const position = front.clone().multiplyScalar(v.rearAxle).addScaledVector(rear, v.frontAxle).divideScalar(v.frontAxle + v.rearAxle);
  const transformed = local => local.clone().multiplyScalar(scale).applyQuaternion(quaternion).add(position);
  function tireGaps() {
    return contacts.map(contact => {
      const anchor = transformed(new T.Vector3(contact.x, 0, contact.z));
      const road = meshSupport(anchor, contact.phase);
      contact.position.copy(road.position); contact.normal.copy(road.normal);
      return anchor.sub(road.position).dot(road.normal) / scale;
    });
  }
  let gaps = tireGaps();
  const tireLift = Math.max(0, v.tireSkin - Math.min(...gaps));
  position.addScaledVector(up, tireLift * scale);
  // The longer body overhang needs a separate clearance check. It is not
  // enough for the camera or four axle points to avoid the asphalt.
  let minimumFloorGap = Infinity;
  const floorSamples = [];
  for (const x of [-v.floorHalfWidth, 0, v.floorHalfWidth]) {
    for (const z of [-v.floorFront, -v.frontAxle, 0, v.rearAxle, v.floorRear]) {
      const point = transformed(new T.Vector3(x, v.floorHeight, z));
      const along = -x * s + z * c;
      const road = meshSupport(point, phase - along * scale / length);
      const gap = point.clone().sub(road.position).dot(road.normal) / scale;
      minimumFloorGap = Math.min(minimumFloorGap, gap);
      floorSamples.push({local: [x, v.floorHeight, z], road: road.position.toArray(), gap});
    }
  }
  const bodyLift = Math.max(0, v.minimumFloorGap - minimumFloorGap);
  position.addScaledVector(up, bodyLift * scale);
  minimumFloorGap += bodyLift;
  gaps = tireGaps();
  return {
    position, quaternion, scale, right, normal: up, tangent: forward,
    lateral, heading, phase, supportNormal: base.normal.clone(),
    // A rigid cabin cannot make all four contact points coplanar on a banked
    // curve. The virtual tires follow the pavement through bounded independent
    // suspension travel; report both the planted tire and its body anchor.
    wheelContacts: contacts.map((contact, i) => ({road: contact.position.toArray(),
      planted: contact.position.clone().addScaledVector(contact.normal, v.tireSkin * scale).toArray(),
      bodyAnchor: transformed(new T.Vector3(contact.x, 0, contact.z)).toArray(),
      gap: v.tireSkin, bodyAnchorGap: gaps[i], suspensionDeflection: gaps[i] - v.tireSkin})),
    maximumWheelGap: v.tireSkin, minimumWheelGap: v.tireSkin,
    maximumBodyAnchorGap: Math.max(...gaps), minimumBodyAnchorGap: Math.min(...gaps),
    maximumSuspensionDeflection: Math.max(...gaps.map(gap => Math.abs(gap - v.tireSkin))),
    wheelResidual: Math.max(...gaps) - Math.min(...gaps),
    minimumFloorGap, rideLift: tireLift + bodyLift, floorSamples,
    footprint: carFootprint({x: lateral, heading}),
  };
}
