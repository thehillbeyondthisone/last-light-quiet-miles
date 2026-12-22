import * as T from 'three/webgpu';

// An inward helix turns around a tilted screw axis. Unlike an abrupt Euler
// bank, one smooth axis rotation preserves comfortable axle contact while the
// actual pavement carries the car from floor to wall, ceiling and child road.
const TURN = Math.PI * 2;
const SHRINK = Math.LN2;
const NORMALIZED_RADIUS = 44;
const SPEED = TURN * NORMALIZED_RADIUS;
const LENGTH = SPEED * .5 / SHRINK;
const DECAY = SHRINK / TURN;
const AXIS = new T.Vector3(.8, 0, .6);
const START_FORWARD = new T.Vector3(0, 0, -1);
const PARALLEL = AXIS.clone().multiplyScalar(AXIS.dot(START_FORWARD));
const PERPENDICULAR = START_FORWARD.clone().sub(PARALLEL);
const CROSS = new T.Vector3().crossVectors(AXIS, START_FORWARD);

function positionAt(u) {
  const widthScale = 1 - .5 * u;
  const angle = -TURN * Math.log(widthScale) / SHRINK;
  const sine = Math.sin(angle), cosine = Math.cos(angle);
  // Exact integrals of the Rodrigues constant/cosine/sine tangent terms.
  const constant = (1 - widthScale) / DECAY;
  const cosIntegral = (DECAY + widthScale * (-DECAY * cosine + sine)) / (1 + DECAY * DECAY);
  const sinIntegral = (1 - widthScale * (DECAY * sine + cosine)) / (1 + DECAY * DECAY);
  return PARALLEL.clone().multiplyScalar(constant)
    .addScaledVector(PERPENDICULAR, cosIntegral).addScaledVector(CROSS, sinIntegral)
    .multiplyScalar(NORMALIZED_RADIUS);
}

export const FOLDED_ROUTE = Object.freeze({
  length: LENGTH,
  driveCycleLength: SPEED,
  ratio: .5,
  halfWidth: 4.1,
  childPosition: Object.freeze(positionAt(1).toArray()),
  childQuaternion: Object.freeze([0, 0, 0, 1]),
  normalizedRadius: NORMALIZED_RADIUS,
  corkscrewAxis: Object.freeze(AXIS.toArray()),
  screwTurns: 1,
  // This is rotation about the tilted screw axis, not a separate Euler bank.
  bankAmplitude: TURN,
  widthDerivative: -.5 / LENGTH,
});

/** Physical arc-length samples include neighboring parent/child wheel probes. */
export function sampleExtendedFoldedRoute(value = 0) {
  const u = Number.isFinite(value) ? value : 0;
  if (u >= 2) throw new RangeError('The folded road reaches its coordinate-space limit at arc fraction 2; renormalize into its child first.');
  const widthScale = 1 - .5 * u;
  const screwAngle = -TURN * Math.log(widthScale) / SHRINK;
  const quaternion = new T.Quaternion().setFromAxisAngle(AXIS, screwAngle);
  if (Math.abs(Math.sin(screwAngle)) < 1e-13 && Math.cos(screwAngle) > 1 - 1e-13) quaternion.identity();
  const tangent = START_FORWARD.clone().applyQuaternion(quaternion);
  const right = new T.Vector3(1, 0, 0).applyQuaternion(quaternion);
  const normal = new T.Vector3(0, 1, 0).applyQuaternion(quaternion);
  return {
    u, position: positionAt(u), tangent, right, normal, quaternion,
    widthScale, arcDistance: u * LENGTH,
    // Kept as aliases for existing HUD/diagnostic consumers; the physical
    // frame is the one axis-angle quaternion above, never composed twice.
    pitchAngle: screwAngle, bankAngle: screwAngle, screwAngle,
    curvature: PERPENDICULAR.length() / (NORMALIZED_RADIUS * widthScale),
  };
}

export function sampleFoldedRoute(value = 0) {
  return sampleExtendedFoldedRoute(T.MathUtils.clamp(Number.isFinite(value) ? value : 0, 0, 1));
}

export function routePoint(u, lateral = 0, normalOffset = 0) {
  const sample = sampleExtendedFoldedRoute(u);
  return sample.position.addScaledVector(sample.right, lateral * sample.widthScale).addScaledVector(sample.normal, normalOffset * sample.widthScale);
}
