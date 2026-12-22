import * as T from 'three/webgpu';
import {attribute, color, cos, normalView, positionLocal, positionViewDirection, sin, uniform, vec3} from 'three/tsl';
import {RECURSION} from './recursiveSpace.js';
import {sampleFoldedRoute} from './foldedRoute.js';
import {createMengerCells} from './mengerCells.js';

// Repeating perforated walls and roofs surround the whole road, rather than
// one isolated gateway. Every recursive copy keeps identical station coverage.
export function createRecursiveLattice(scene, {low = false} = {}) {
  const root = new T.Group(); root.name = 'Bronze / surrounding recursive environment'; scene.add(root);
  const material = new T.MeshStandardNodeMaterial({name: 'Bronze / deep recursive wall cavities', color: 0xb7874d, metalness: .64, roughness: .44});
  const clock = uniform(0), amount = uniform(0), center = attribute('bronzeCell', 'vec3');
  const parent = center.mul(3).round().div(3), child = center.sub(parent);
  const turn = sin(clock.mul(.86).add(parent.z.mul(9))).mul(1.12).mul(amount);
  const folded = vec3(child.x.mul(cos(turn)).sub(child.y.mul(sin(turn))), child.x.mul(sin(turn)).add(child.y.mul(cos(turn))), child.z);
  const opening = sin(clock.mul(.93).add(parent.x.mul(12)).sub(parent.y.mul(7))).mul(.14).mul(amount);
  const growth = sin(clock.mul(.77).add(parent.y.mul(11))).mul(.13).mul(amount);
  material.positionNode = positionLocal.add(folded.sub(child)).add(parent.mul(opening))
    .add(positionLocal.sub(center).mul(growth)).clamp(-.64, .64);
  const rim = normalView.dot(positionViewDirection).abs().oneMinus().pow(3);
  material.emissiveNode = color(0xb44b10).mul(rim.mul(.13).add(.012));

  const matrix = new T.Matrix4(), tint = new T.Color();
  const levels = [1, 2].map(depth => {
    const cells = createMengerCells(depth), geometry = new T.BoxGeometry(1, 1, 1);
    geometry.setAttribute('bronzeCell', new T.InstancedBufferAttribute(new Float32Array(cells.flatMap(cell => cell.slice(0, 3))), 3));
    return {geometry, cells};
  });
  function createMesh(level) {
    const {geometry, cells} = levels[level];
    const mesh = new T.InstancedMesh(geometry, material, cells.length);
    mesh.name = level ? 'Bronze / fine Menger wall' : 'Bronze / recursive wall mass';
    cells.forEach(([x, y, z, size], index) => {
      // Map the recursive cells onto an open scroll instead of a flat block.
      // Each cube turns with the fold; the GPU keeps its smaller cavities alive.
      const angle = y * 4.7 + x * 1.2, radius = .29 + x * .22;
      const cx = Math.sin(angle) * radius, cy = Math.cos(angle) * radius - .025;
      const cz = z * .8 + Math.sin(angle * 1.2) * .075;
      matrix.makeRotationZ(-angle); matrix.scale(new T.Vector3(size * .975, size * .975, size * .975));
      matrix.setPosition(cx, cy, cz); mesh.setMatrixAt(index, matrix);
      const shade = .76 + .22 * Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) * 2;
      tint.setRGB(shade, shade * .92, shade * .79); mesh.setColorAt(index, tint);
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = !low; mesh.boundingSphere = new T.Sphere(new T.Vector3(), 1.12);
    mesh.userData.gpuLocalBounds = {min: [-.64, -.64, -.64], max: [.64, .64, .64]};
    mesh.userData.collisionRole = 'solid';
    return mesh;
  }
  const copyCount = RECURSION.last - RECURSION.first + 1;
  let mode = low ? 2 : 3, stations = [], pool = [], stationCount = 0;
  let active = [], lastTime = 0, lastAmount = 0;
  const rotation = new T.Matrix4(), localQuaternion = new T.Quaternion();
  const worldCenter = new T.Vector3(), carCenter = new T.Vector3();

  function clearPool() {
    for (const {group, panels} of pool) {
      group.removeFromParent();
      for (const {meshes} of panels) meshes.forEach(mesh => mesh.dispose());
    }
    pool = []; active = [];
  }
  function build(count) {
    clearPool(); stationCount = count;
    stations = Array.from({length: count}, (_, index) => ({index, u: (index + .5) / count, road: sampleFoldedRoute((index + .5) / count)}));
    pool = Array.from({length: copyCount}, () => {
      const group = new T.Group(); root.add(group); const panels = [];
      for (const station of stations) for (const side of [-1, 1, 0]) {
        const limb = new T.Group(); limb.name = side ? 'Bronze / surrounding Menger wall' : 'Bronze / perforated recursive roof'; group.add(limb);
        limb.userData.fractalPanel = {station: station.index, side};
        const meshes = [createMesh(0), createMesh(1)]; meshes.forEach(mesh => limb.add(mesh));
        panels.push({limb, meshes, side, station, distance: Infinity});
      }
      return {group, panels};
    });
  }
  function setMode(value) {
    mode = Number(value) >= 3 && !low ? 3 : Number(value) > 0 ? 2 : 0; root.visible = Boolean(mode);
    if (mode && stationCount !== (mode === 3 ? 16 : 6)) build(mode === 3 ? 16 : 6);
  }
  function update(time, engulfment, ignored, frame) {
    clock.value = lastTime = time; amount.value = lastAmount = engulfment;
    active = [];
    if (!frame || !mode) return;
    carCenter.copy(sampleFoldedRoute(frame.u).position);
    const candidates = [];
    for (const copy of frame.copies) {
      const {group, panels} = pool[copy.slot];
      group.position.set(copy.x, copy.y, copy.z); group.scale.setScalar(copy.scale); group.quaternion.fromArray(copy.quaternion);
      group.userData.recursionCopy = copy;
      for (const panel of panels) {
        const {limb, side, station} = panel, road = station.road, w = road.widthScale;
        const phase = time * .66 + station.index * .63 + copy.logicalDepth * .47;
        const swell = engulfment * (.75 + .25 * Math.sin(phase));
        // The whole bronze mass grows and folds toward the carriageway. The
        // roof drops over the car while the side walls close along its edges.
        // Keep a conservative envelope around every GPU-deformed cell so the
        // physical corkscrew and the complete steered car remain clear.
        limb.rotation.set(Math.sin(phase * .73 + side * .3) * .11 * engulfment,
          Math.sin(phase * .61) * .13 * engulfment, side * Math.sin(phase) * .12 * engulfment);
        limb.scale.set((side ? 4 + swell * 3 : 13.4) * w,
          (side ? 10 + swell * 2 : 2.2 + swell * 1.8) * w, 12 * w);
        rotation.makeRotationFromEuler(limb.rotation);
        const e = rotation.elements, sx = limb.scale.x * .64, sy = limb.scale.y * .64, sz = limb.scale.z * .64;
        const hx = Math.abs(e[0]) * sx + Math.abs(e[4]) * sy + Math.abs(e[8]) * sz;
        const hy = Math.abs(e[1]) * sx + Math.abs(e[5]) * sy + Math.abs(e[9]) * sz;
        const x = side ? side * ((6.2 - swell * 1.6) * w + hx) : 0;
        const y = side ? hy + .04 * w : hy + (6.6 - swell * 3.2) * w;
        localQuaternion.setFromEuler(limb.rotation); limb.quaternion.copy(road.quaternion).multiply(localQuaternion);
        limb.position.copy(road.position).addScaledVector(road.right, x).addScaledVector(road.normal, y);
        worldCenter.copy(limb.position).multiplyScalar(copy.scale).applyQuaternion(group.quaternion).add(group.position);
        panel.distance = worldCenter.distanceTo(carCenter) * frame.normalizationScale;
        panel.key = copy.logicalDepth * 1000 + station.index * 3 + side + 1;
        candidates.push(panel);
      }
    }
    // Physical distances are invariant under the child rebase. Fine detail can
    // move between nearby panels; no copy ever loses its structural coverage.
    const nearest = candidates.slice().sort((a, b) => a.distance - b.distance || a.key - b.key);
    const finest = new Set(mode === 3 ? nearest.slice(0, 12) : []);
    const shadowed = new Set(!low ? nearest.filter(panel => panel.distance < 42).slice(0, 24) : []);
    for (const panel of candidates) {
      const high = finest.has(panel), selected = panel.meshes[high ? 1 : 0];
      panel.meshes[0].visible = !high; panel.meshes[1].visible = high;
      panel.meshes.forEach(mesh => {mesh.castShadow = shadowed.has(panel);});
      active.push(selected);
    }
    root.scale.setScalar(frame.normalizationScale); root.updateMatrixWorld(true);
  }
  setMode(mode);
  return {root, update, setMode, collisionSurfaces: () => root.visible ? active : [],
    diagnostics: () => ({mode, instances: root.visible ? active.reduce((sum, mesh) => sum + mesh.count, 0) : 0,
      animatedGroups: root.visible ? active.length : 0, time: lastTime, engulfment: lastAmount,
      model: 'curling Menger scrolls and perforated crowns', coverageStations: stationCount,
      recursiveCopies: copyCount, sideWalls: root.visible ? copyCount * stationCount * 2 : 0,
      crowns: root.visible ? copyCount * stationCount : 0, maximumFinePanels: 12, maximumShadowPanels: 24,
      gpuCavityMotion: true, instanceMatrixUploadsPerFrame: 0}),
    dispose() {clearPool(); levels.forEach(({geometry}) => geometry.dispose()); material.dispose(); root.removeFromParent();}};
}
