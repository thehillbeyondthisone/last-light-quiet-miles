import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createJourneyLayout} from '../src/z31/journeyLayout.js';
import {createRoadDelineators} from '../src/z31/roadDelineators.js';

test('nearby metric reflectors stay fixed in the road frame and obey the low quality pool budget',()=>{
  const layout=createJourneyLayout(),frame=new THREE.Group(),markers=createRoadDelineators({frame,layout});
  const p=layout.segments.find(s=>s.id==='highway').samples.find(p=>p.distance>850);
  const state={x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,lights:1};markers.update(state,.2);
  const initial=markers.diagnostics();assert.ok(initial.visible>40&&initial.visible<=initial.capacity);
  const matrix=new THREE.Matrix4();markers.mesh.getMatrixAt(0,matrix);
  const position=new THREE.Vector3().setFromMatrixPosition(matrix);
  assert.ok(Math.hypot(position.x-p.x,position.z-p.z)<initial.distance);
  // Changing the camera/car heading never rotates local marker placements.
  state.heading+=.1;markers.update(state,.2);const again=new THREE.Matrix4();markers.mesh.getMatrixAt(0,again);
  assert.deepEqual(again.elements,matrix.elements);
  markers.setQuality(true);markers.update(state,.2);assert.ok(markers.diagnostics().visible<initial.visible);
  assert.equal(markers.diagnostics().distance,75);assert.equal(initial.extraPasses,0);
  assert.equal(markers.mesh.userData.collisionHeightIgnore,true);
  assert.equal(markers.mesh.parent,frame);
});
