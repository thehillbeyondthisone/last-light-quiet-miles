import * as T from 'three/webgpu';
import {FOLDED_ROUTE} from './foldedRoute.js';

// Each child is the actual end of the curved parent road, including its
// orientation. A level change rebases the world and car together.
export const RECURSION = Object.freeze({ratio: .5, cycleLength: FOLDED_ROUTE.driveCycleLength, first: -2, last: 7});
const mod = (value, modulus) => ((value % modulus) + modulus) % modulus;
const child = new T.Matrix4().compose(new T.Vector3(...FOLDED_ROUTE.childPosition), new T.Quaternion(...FOLDED_ROUTE.childQuaternion), new T.Vector3(.5, .5, .5));
function childPower(index) {
  const result = new T.Matrix4(), step = index < 0 ? child.clone().invert() : child;
  for (let i = 0; i < Math.abs(index); i++) result.multiply(step);
  return result;
}
export function recursiveFrame(travel = 0) {
  const progress = (Number.isFinite(travel) ? travel : 0) / RECURSION.cycleLength;
  const depth = Math.floor(progress), fraction = progress - depth;
  const u = 2 * (1 - 2 ** -fraction), widthScale = 2 ** -fraction;
  const copies = [], point = new T.Vector3(), rotation = new T.Quaternion(), size = new T.Vector3();
  const count = RECURSION.last - RECURSION.first + 1;
  for (let index = RECURSION.first; index <= RECURSION.last; index++) {
    const logScale = -index, scale = 2 ** logScale;
    const logicalDepth = depth + index;
    childPower(index).decompose(point, rotation, size);
    copies.push({index, slot: mod(logicalDepth, count), logicalDepth, logScale, scale,
      x: point.x, y: point.y, z: point.z, quaternion: rotation.toArray()});
  }
  const joins = copies.slice(0, -1).map((copy, i) => {
    const end = new T.Vector3(...FOLDED_ROUTE.childPosition).multiplyScalar(copy.scale).applyQuaternion(new T.Quaternion(...copy.quaternion)).add(new T.Vector3(copy.x, copy.y, copy.z));
    return {parentDepth: copy.logicalDepth, childDepth: copies[i + 1].logicalDepth,
      parentExit: end.toArray(), childEntry: [copies[i + 1].x, copies[i + 1].y, copies[i + 1].z]};
  });
  return {depth, fraction, u, widthScale, normalizationScale: 1 / widthScale, progress, cycleLength: RECURSION.cycleLength, copies, joins};
}
