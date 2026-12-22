import * as T from 'three/webgpu';
import {color, normalView, positionViewDirection, uniform} from 'three/tsl';
import {sampleFoldedRoute} from './foldedRoute.js';
import {createMengerCells} from './mengerCells.js';

// The original perforated bronze volume is bent row by row into a broad
// scroll. Parent sections hinge independently; all smaller cavities remain.
export function createEngulfingLattice(scene, {low = false} = {}) {
  const root = new T.Group(); root.name = 'Bronze / folding recursive volumes'; scene.add(root);
  const geometry = new T.BoxGeometry(1, 1, 1); geometry.computeBoundingBox();
  const light = uniform(0);
  const material = new T.MeshStandardNodeMaterial({name: 'Bronze / folding Menger cavities',
    color: 0xb7874d, roughness: .44, metalness: .64});
  const rim = normalView.dot(positionViewDirection).abs().oneMinus().pow(3);
  material.emissiveNode = color(0xb44b10).mul(rim.mul(.13).add(light));
  const capacity = low ? 100 : 2800, spacing = 5;
  const mesh = new T.InstancedMesh(geometry, material, capacity);
  mesh.name = 'Bronze / original fractal masses curling over the road';
  mesh.count = 0; mesh.frustumCulled = false; mesh.receiveShadow = !low;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.userData.collisionRole = 'solid'; root.add(mesh);

  const levels = [1, 2].map(depth => {
    const cells = createMengerCells(depth), rows = [...new Set(cells.map(cell => cell[1]))].sort((a, b) => a - b)
      .map(y => ({u: y + .5, origin: new T.Vector3(), x: new T.Vector3(), y: new T.Vector3(), z: new T.Vector3(),
        span: 1, folds: [-1, 0, 1].map(() => ({quaternion: new T.Quaternion(), x: new T.Vector3(), z: new T.Vector3()}))}));
    return {depth, rows, cells: cells.map(([x, y, z, size]) => ({x, z, size,
      row: rows.findIndex(row => Math.abs(row.u - y - .5) < 1e-8), column: Math.round(z * 3) + 1}))};
  });
  const pose = new T.Object3D(), routeRotation = new T.Quaternion(), copyRotation = new T.Quaternion();
  const origin = new T.Vector3(), right = new T.Vector3(), up = new T.Vector3(), forward = new T.Vector3();
  const carRight = new T.Vector3(), carUp = new T.Vector3(), carScale = new T.Vector3();
  const inverseCar = new T.Matrix4(), carMatrix = new T.Matrix4(), local = new T.Matrix4(), basis = new T.Matrix4();
  const bounds = new T.Box3(), envelope = new T.Box3(new T.Vector3(-.5, -.5, -.5), new T.Vector3(.5, .5, .5));
  const pocket = new T.Box3(new T.Vector3(-1.2, -.15, -3.3), new T.Vector3(1.2, 2.35, 2.3));
  const nearby = pocket.clone().expandByScalar(1.25);
  const point = new T.Vector3(), curve = new T.Vector3(), before = new T.Vector3(), after = new T.Vector3();
  const tangent = new T.Vector3(), normal = new T.Vector3(), binormal = new T.Vector3(), zAxis = new T.Vector3(0, 0, 1);
  const rowQuaternion = new T.Quaternion(), hinge = new T.Quaternion(), yAxis = new T.Vector3(0, 1, 0);
  let mode = low ? 2 : 3, visible = 0, parted = 0, chunks = 0, lastAmount = 0, nearBodyCells = 0, greatestCurl = 0;

  function centerline(out, u, side, phase, swell, curl) {
    const angle = u * curl + Math.sin(phase) * u * .45;
    const radius = (2.5 - u * 1.55) * Math.sin(u * Math.PI * .5) * swell;
    return out.set(side * (4.6 * (1 - u) + Math.cos(angle) * radius),
      .05 + (6.2 * u - 2 * u * u) * (.7 + swell * .3) + Math.sin(angle) * radius,
      Math.sin(angle * .67 + side) * u * (1 + swell) + Math.sin(phase + u * 3) * u * .45);
  }
  function protectBody() {
    // Bend the material around a soft body-shaped pocket. This moves the
    // existing recursive cells; it does not add a different surface or motif.
    point.copy(pose.position).applyMatrix4(inverseCar);
    const x = point.x, y = point.y - 1.0, z = point.z + .4;
    const radius = Math.max(.0001, ((x / 1.5) ** 4 + (y / 1.45) ** 4 + (z / 3.65) ** 4) ** .25);
    const blend = Math.max(0, .14 - Math.abs(radius - 1.04)) / .14;
    const expanded = Math.max(radius, 1.04) + blend * blend * .035;
    if (expanded > radius) {
      const scale = expanded / radius;
      if (Math.abs(x) + Math.abs(y) + Math.abs(z) < .00001) point.set(0, 2.6, -.4);
      else point.set(x * scale, 1 + y * scale, -.4 + z * scale);
      pose.position.copy(point).applyMatrix4(carMatrix);
    }
    pose.updateMatrix(); local.multiplyMatrices(inverseCar, pose.matrix);
    bounds.copy(envelope).applyMatrix4(local);
    if (bounds.intersectsBox(nearby)) nearBodyCells++;
    if (bounds.intersectsBox(pocket)) {
      const sideways = bounds.min.x + bounds.max.x < 0 ? pocket.min.x - bounds.max.x : pocket.max.x - bounds.min.x;
      const rise = pocket.max.y - bounds.min.y;
      if (Math.abs(sideways) < rise) pose.position.addScaledVector(carRight, sideways * carScale.x);
      else pose.position.addScaledVector(carUp, rise * carScale.x);
      pose.updateMatrix(); parted++;
    }
  }
  function update({time, amount, travel, frame, carPose}) {
    visible = 0; parted = 0; chunks = 0; nearBodyCells = 0; greatestCurl = 0; lastAmount = amount;
    root.visible = mode > 0 && amount > .001;
    if (!root.visible) {mesh.count = 0; return;}
    carScale.setScalar(carPose.scale); carMatrix.compose(carPose.position, carPose.quaternion, carScale); inverseCar.copy(carMatrix).invert();
    carRight.set(1, 0, 0).applyQuaternion(carPose.quaternion); carUp.set(0, 1, 0).applyQuaternion(carPose.quaternion);
    const fine = mode === 3 && !low, level = levels[fine ? 1 : 0], stations = fine ? 7 : 5, half = Math.floor(stations / 2);
    const center = Math.floor(travel / spacing), reveal = T.MathUtils.smoothstep(amount, 0, .55);
    light.value = .018 + amount * (.012 + .008 * Math.sin(time * .8));
    for (let index = 0; index < stations; index++) {
      const station = center + index - half, distance = station * spacing;
      const edge = 1 - T.MathUtils.smoothstep(Math.abs(distance - travel), (half - 1) * spacing, half * spacing);
      if (edge <= .00001) continue;
      const progress = distance / frame.cycleLength, depth = Math.floor(progress);
      const road = sampleFoldedRoute(2 * (1 - 2 ** -(progress - depth)));
      const copy = frame.copies.find(copy => copy.logicalDepth === depth); if (!copy) continue;
      copyRotation.fromArray(copy.quaternion); routeRotation.copy(copyRotation).multiply(road.quaternion);
      right.set(1, 0, 0).applyQuaternion(routeRotation); up.set(0, 1, 0).applyQuaternion(routeRotation); forward.set(0, 0, 1).applyQuaternion(routeRotation);
      origin.copy(road.position).multiplyScalar(copy.scale).applyQuaternion(copyRotation).add(point.set(copy.x, copy.y, copy.z));
      const w = road.widthScale * copy.scale, fade = reveal * edge;
      // Alternating whole masses reveal their folded silhouette instead of
      // pairing up into regularly spaced portals across the carriageway.
      for (const side of [station % 2 === 0 ? -1 : 1]) {
        const phase = time * .64 - station * .83 + side * 1.35;
        const swell = reveal * (.73 + .27 * Math.sin(phase));
        const curl = 5.7 + 1.65 * Math.sin(phase * .73);
        const thickness = 1.65 + swell * 1.1, breadth = 4.8 + swell * 1.0;
        greatestCurl = Math.max(greatestCurl, curl); chunks++;
        for (const row of level.rows) {
          centerline(curve, row.u, side, phase, swell, curl);
          centerline(before, row.u - .002, side, phase, swell, curl);
          centerline(after, row.u + .002, side, phase, swell, curl);
          tangent.subVectors(after, before).divideScalar(.004);
          row.span = T.MathUtils.clamp(tangent.length(), 3.5, 12); tangent.normalize();
          normal.crossVectors(tangent, zAxis);
          if (normal.lengthSq() < 1e-10) normal.set(1, 0, 0);
          normal.normalize(); binormal.crossVectors(normal, tangent).normalize();
          basis.makeBasis(normal, tangent, binormal); rowQuaternion.setFromRotationMatrix(basis);
          row.origin.copy(origin).addScaledVector(right, curve.x * w).addScaledVector(up, curve.y * w).addScaledVector(forward, curve.z * w);
          row.x.copy(normal).applyQuaternion(routeRotation); row.y.copy(tangent).applyQuaternion(routeRotation); row.z.copy(binormal).applyQuaternion(routeRotation);
          for (let column = 0; column < 3; column++) {
            const fold = row.folds[column];
            const opening = Math.sin(phase * .82 + row.u * 3.1 + (column - 1) * 1.5) * .36 * swell;
            hinge.setFromAxisAngle(yAxis, opening);
            fold.quaternion.copy(routeRotation).multiply(rowQuaternion).multiply(hinge);
            fold.x.set(1, 0, 0).applyQuaternion(fold.quaternion); fold.z.set(0, 0, 1).applyQuaternion(fold.quaternion);
          }
        }
        for (const cell of level.cells) {
          const row = level.rows[cell.row], fold = row.folds[cell.column], parentZ = (cell.column - 1) / 3;
          pose.position.copy(row.origin).addScaledVector(row.z, parentZ * breadth * w * fade)
            .addScaledVector(fold.x, cell.x * thickness * w * fade).addScaledVector(fold.z, (cell.z - parentZ) * breadth * w * fade);
          pose.quaternion.copy(fold.quaternion);
          const size = cell.size * .975 * w * fade;
          pose.scale.set(thickness * size, row.span * size, breadth * size);
          protectBody(); mesh.setMatrixAt(visible++, pose.matrix);
        }
      }
    }
    mesh.count = visible; mesh.instanceMatrix.needsUpdate = true; root.scale.setScalar(frame.normalizationScale); root.updateMatrixWorld(true);
  }
  return {root, update, setMode(value) {mode = Number(value) > 0 ? (Number(value) >= 3 && !low ? 3 : 2) : 0;},
    collisionSurfaces: () => root.visible && mesh.count > 0 ? [mesh] : [],
    diagnostics: () => ({active: root.visible, model: 'original Menger volumes curling and folding', cells: visible, cubes: visible,
      chunks, cellsPerChunk: mode === 3 && !low ? 400 : 20, recursionDepth: mode === 3 && !low ? 2 : 1,
      partedCells: parted, nearBodyCells, curlRadians: greatestCurl, amount: lastAmount, sourceGeometry: 'recursive Menger volume',
      stations: mode === 3 && !low ? 7 : 5, spacing, maximumDistance: (mode === 3 && !low ? 3 : 2) * spacing,
      bodyPocket: {min: pocket.min.toArray(), max: pocket.max.toArray()}, draws: root.visible && visible ? 1 : 0,
      maximumCells: capacity, extraPasses: 0, roadAnchored: true, preservesCavities: true, tubes: false}),
    dispose() {root.removeFromParent(); mesh.dispose(); geometry.dispose(); material.dispose();}};
}
