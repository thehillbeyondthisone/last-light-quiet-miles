import * as T from 'three/webgpu';
import {color, uniform} from 'three/tsl';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {sampleFoldedRoute, FOLDED_ROUTE} from './foldedRoute.js';

// The carrier is the actual loop the wheels follow. Every visible smaller
// highway repeats this same sampled surface under the child similarity.
export function createRecursiveMotif({low = false} = {}) {
  const root = new T.Group(); root.name = 'Recursion / drivable folded highway'; root.userData.recursiveMotif = true;
  const solids = [], geometries = [], glow = uniform(.45);
  const asphalt = new T.MeshStandardNodeMaterial({name: 'Folded road / graphite asphalt', color: 0x303734, roughness: .8, metalness: .22, side: T.DoubleSide});
  const bronze = new T.MeshStandardNodeMaterial({name: 'Folded road / bronze guide bridges', color: 0x776347, roughness: .48, metalness: .55, side: T.DoubleSide});
  const paint = new T.MeshStandardNodeMaterial({name: 'Folded road / continuous amber paint', color: 0xf0ca83, roughness: .58, metalness: .2, side: T.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
  paint.emissiveNode = color(0xe9a64d).mul(glow);
  const rows = low ? 192 : 320;

  function surface(name, geometry, material, role = 'decoration') {
    geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere(); geometries.push(geometry);
    const mesh = new T.Mesh(geometry, material); mesh.name = name; mesh.userData.collisionRole = role; root.add(mesh);
    if (role !== 'paint') solids.push(mesh);
    return mesh;
  }
  function point(u, lateral, height = 0) {
    const pose = sampleFoldedRoute(u);
    return pose.position.clone().addScaledVector(pose.right, lateral * pose.widthScale).addScaledVector(pose.normal, height * pose.widthScale);
  }
  function strip(start, end, subdivisions, left, right, height = 0, columns = 1) {
    const positions = [], uvs = [], indices = [];
    for (let row = 0; row <= subdivisions; row++) {
      const u = T.MathUtils.lerp(start, end, row / subdivisions);
      for (let col = 0; col <= columns; col++) {
        const lateral = T.MathUtils.lerp(left, right, col / columns), p = point(u, lateral, height);
        positions.push(p.x, p.y, p.z); uvs.push((lateral / FOLDED_ROUTE.halfWidth + 1) / 2, u);
      }
      if (row) for (let col = 0; col < columns; col++) {
        const i = row * (columns + 1) + col, previous = i - columns - 1;
        indices.push(previous, previous + 1, i, previous + 1, i + 1, i);
      }
    }
    const geometry = new T.BufferGeometry(); geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); geometry.setIndex(indices); return geometry;
  }
  const carrier = surface('Recursive road / connected tapered pavement', strip(0, 1, rows, -FOLDED_ROUTE.halfWidth, FOLDED_ROUTE.halfWidth, 0, 2), asphalt, 'drive-surface');
  carrier.userData.surfaceRows = rows; carrier.userData.surfaceColumns = 2;
  carrier.userData.routeLength = FOLDED_ROUTE.length;
  carrier.userData.contactSource = 'sampleFoldedRoute';
  carrier.userData.entryEdgeIndices = [0, 2]; carrier.userData.exitEdgeIndices = [rows * 3, rows * 3 + 2];

  const paintParts = [];
  for (const edge of [-3.82, 3.82]) paintParts.push(strip(0, 1, rows, edge - .032, edge + .032, .004));
  const dashCount = Math.max(20, Math.round(FOLDED_ROUTE.length / 7.5));
  for (let dash = 0; dash < dashCount; dash++) {
    const a = (dash + .12) / dashCount, b = (dash + .53) / dashCount;
    paintParts.push(strip(a, b, low ? 3 : 5, -.045, .045, .005));
  }

  // Guides sit outside the protected driving footprint. They follow the same
  // banking frame, so a ceiling section has its guards beside the wheels too.
  const guideParts = [], guideRows = rows / 2;
  for (const side of [-1, 1]) {
    const a = side * 4.32, b = side * 4.48;
    guideParts.push(strip(0, 1, guideRows, Math.min(a, b), Math.max(a, b), .13));
    // A low tapered retaining lip, not a wall across the car's path.
    const positions = [], uvs = [], indices = [];
    for (let row = 0; row <= guideRows; row++) {
      const u = row / guideRows;
      for (const height of [-.10, .13]) {const p = point(u, a, height); positions.push(p.x, p.y, p.z); uvs.push((height + .1) / .23, u);}
      if (row) {const i = row * 2; indices.push(i - 2, i - 1, i, i - 1, i + 1, i);}
    }
    const geometry = new T.BufferGeometry(); geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3)); geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); geometry.setIndex(indices); guideParts.push(geometry);
  }
  const guides = mergeGeometries(guideParts); guideParts.forEach(geometry => geometry.dispose());
  surface('Recursive road / wheel-aligned edge guides', guides, bronze);

  // Three recognisable portals make the full-size loop and all smaller copies
  // readable. Every arch is attached to the local road normal, not world up.
  const archParts = [], basis = new T.Matrix4(), transform = new T.Matrix4();
  for (const u of [.14, .46, .78]) {
    const pose = sampleFoldedRoute(u), w = pose.widthScale;
    basis.compose(pose.position, pose.quaternion, new T.Vector3(w, w, w));
    function archBox(width, height, depth, x, y) {
      const geometry = new T.BoxGeometry(width, height, depth);
      transform.makeTranslation(x, y, 0); geometry.applyMatrix4(transform); geometry.applyMatrix4(basis); archParts.push(geometry);
    }
    for (const side of [-1, 1]) archBox(.3, 7.3, .45, side * 6.15, 3.65);
    archBox(12.6, .32, .45, 0, 7.3);
  }
  const arches = mergeGeometries(archParts); archParts.forEach(geometry => geometry.dispose());
  surface('Recursive road / road-normal bridge apertures', arches, bronze);
  const paintGeometry = mergeGeometries(paintParts); paintParts.forEach(geometry => geometry.dispose());
  surface('Recursive road / lane markings repeated at every scale', paintGeometry, paint, 'paint');

  let time = 0, amount = 0, logScale = 0;
  return {root, collisionSurfaces: () => solids,
    update(nextTime, nextAmount, nextLogScale) {time = nextTime; amount = nextAmount; logScale = nextLogScale; glow.value = .38 + .12 * amount + .035 * Math.sin(time * .55 + logScale * Math.PI * 2);},
    diagnostics: () => ({model: 'actual curved drivable loop', routeLength: FOLDED_ROUTE.length, roadRows: rows, foldedRoads: 1,
      surroundingHighways: 0, bridgeApertures: 3, solidMeshes: solids.length,
      triangles: geometries.reduce((sum, geometry) => sum + (geometry.index?.count ?? geometry.attributes.position.count) / 3, 0),
      vertices: geometries.reduce((sum, geometry) => sum + geometry.attributes.position.count, 0), time, amount, logScale}),
    dispose() {root.removeFromParent(); geometries.forEach(geometry => geometry.dispose()); asphalt.dispose(); bronze.dispose(); paint.dispose();},
  };
}


