// The safe lane contains the full rotated car, not just its camera or origin.
// Local -Z is the nose. Dimensions deliberately include the mirrors and hood.
export const DRIVE_SAFETY = Object.freeze({
  laneHalfWidth: 4.1,
  carHalfWidth: .95,
  carFront: 3,
  carBack: 2,
  carTop: 2.1,
  margin: .25,
  maxHeading: .3,
});

const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function dimensions(options) {
  const limits = {...DRIVE_SAFETY};
  for (const key of Object.keys(limits)) {
    if (Number.isFinite(options[key]) && options[key] > 0) limits[key] = options[key];
  }
  return limits;
}

function footprintOffsets(heading, limits) {
  const c = Math.cos(heading), s = Math.sin(heading);
  const sideX = limits.carHalfWidth * Math.abs(c);
  const sideZ = limits.carHalfWidth * Math.abs(s);
  return {
    minX: -sideX + Math.min(-limits.carFront * s, limits.carBack * s),
    maxX: sideX + Math.max(-limits.carFront * s, limits.carBack * s),
    minZ: -sideZ + Math.min(-limits.carFront * c, limits.carBack * c),
    maxZ: sideZ + Math.max(-limits.carFront * c, limits.carBack * c),
  };
}

export function carFootprint(pose = {}, options = {}) {
  const limits = dimensions(options);
  const x = finite(pose.x), z = finite(pose.z);
  const heading = clamp(finite(pose.heading), -limits.maxHeading, limits.maxHeading);
  const box = footprintOffsets(heading, limits);
  return {
    minX: x + box.minX, maxX: x + box.maxX,
    minZ: z + box.minZ, maxZ: z + box.maxZ,
    minY: 0, maxY: limits.carTop,
  };
}

export function laneCenterLimits(heading = 0, options = {}) {
  const limits = dimensions(options);
  const box = footprintOffsets(clamp(finite(heading), -limits.maxHeading, limits.maxHeading), limits);
  return {min: -limits.laneHalfWidth + limits.margin - box.minX,
    max: limits.laneHalfWidth - limits.margin - box.maxX};
}

// During a steering step the rotated footprint can widen before the car has
// moved sideways. Check the entire heading interval, not only the final pose.
function sweptCenterLimits(start, end, limits) {
  const angles = [start, end];
  if (start * end <= 0) angles.push(0);
  // The extrema of a*sin(h)+b*cos(h) can occur between the two headings.
  const lo = Math.min(start, end), hi = Math.max(start, end);
  for (const length of [limits.carFront, limits.carBack]) {
    for (const sign of [-1, 1]) {
      const extreme = sign * Math.atan2(length, limits.carHalfWidth);
      if (extreme >= lo && extreme <= hi) angles.push(extreme);
    }
  }
  let min = -Infinity, max = Infinity;
  for (const heading of angles) {
    const allowed = laneCenterLimits(heading, limits);
    min = Math.max(min, allowed.min); max = Math.min(max, allowed.max);
  }
  if (min > max) throw new RangeError('The lane is too narrow for the rotated vehicle and its margin.');
  return {min, max};
}

/**
 * Advance by signed distance while sliding safely along the road edge.
 * `pose.heading` is the previous angle; options.heading may request a new one.
 * The edge removes only outward movement. Forward/reverse travel continues,
 * and a blocked heading gently unwinds instead of leaving the car grinding
 * against the same boundary. The returned footprint excludes the margin.
 */
export function resolveDriveStep(pose = {}, distance = 0, options = {}) {
  const limits = dimensions(options);
  const previousHeading = clamp(finite(pose.heading), -limits.maxHeading, limits.maxHeading);
  const requestedHeading = clamp(finite(options.heading, previousHeading), -limits.maxHeading, limits.maxHeading);
  const allowed = sweptCenterLimits(previousHeading, requestedHeading, limits);
  const oldX = finite(pose.x), oldZ = finite(pose.z), travel = finite(distance);
  const startX = clamp(oldX, allowed.min, allowed.max);
  const lateral = -Math.sin(requestedHeading) * travel;
  const proposedX = startX + lateral;
  const x = clamp(proposedX, allowed.min, allowed.max);
  const z = oldZ - Math.cos(requestedHeading) * travel;
  const contact = Math.abs(x - proposedX) > 1e-10 || Math.abs(startX - oldX) > 1e-10;
  const outward = proposedX < allowed.min || proposedX > allowed.max;
  const heading = outward ? requestedHeading * Math.exp(-Math.abs(travel) * 2.5) : requestedHeading;
  return {
    x, z, heading, contact,
    lateralCorrection: x - (oldX + lateral),
    forwardTravel: oldZ - z,
    footprint: carFootprint({x, z, heading}, limits),
  };
}
