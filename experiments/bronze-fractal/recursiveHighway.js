import * as T from 'three/webgpu';
import {createRecursiveMotif} from './recursiveMotif.js';
import {recursiveFrame, RECURSION} from './recursiveSpace.js';

// A bounded pool renders exact smaller copies of one road. The transform
// V+s(P-V) makes adjoining copies meet even while scale changes continuously.
export function createRecursiveHighway(scene, {low = false} = {}) {
  const root = new T.Group(); root.name = 'Highway / endless nested copies'; scene.add(root);
  const count = RECURSION.last - RECURSION.first + 1;
  const pool = Array.from({length: count}, () => createRecursiveMotif({low}));
  pool.forEach(motif => root.add(motif.root));
  let mode = low ? 2 : 3, frame = recursiveFrame(), clock = 0, amount = 0;
  function setMode(level) {mode = Number(level); root.visible = mode !== 0;}
  function update(time, engulfment, travel) {
    clock = time; amount = engulfment; frame = recursiveFrame(travel);
    for (const copy of frame.copies) {
      const motif = pool[copy.slot];
      motif.root.position.set(copy.x, copy.y, copy.z); motif.root.scale.setScalar(copy.scale);
      motif.root.quaternion.fromArray(copy.quaternion);
      motif.root.userData.recursionCopy = copy;
      motif.update(time, engulfment, copy.logScale);
    }
    root.scale.setScalar(frame.normalizationScale); root.updateMatrixWorld(true);
  }
  return {root, update, setMode, frame: () => frame,
    collisionSurfaces: () => root.visible ? pool.flatMap(motif => motif.collisionSurfaces()) : [],
    diagnostics: () => ({...frame, model: 'drivable inward spiral highways', shaderTime: clock, engulfment: amount,
      renderedCopies: root.visible ? count : 0, roadInstances: root.visible ? pool.reduce((sum, motif) => sum + motif.diagnostics().solidMeshes, 0) : 0,
      foldedSheets: root.visible ? count * 2 : 0}),
    dispose() {pool.forEach(motif => motif.dispose()); root.removeFromParent();}};
}
