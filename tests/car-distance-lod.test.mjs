import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createCarDistanceLod} from '../src/z31/carDistanceLod.js';

function fixture(){
  const scene=new THREE.Scene(),model=new THREE.Group(),camera=new THREE.PerspectiveCamera();
  const geometry=new THREE.BoxGeometry(2,1,4),material=new THREE.MeshStandardMaterial();
  const body=new THREE.Mesh(geometry,material);model.add(body);model.position.set(0,.6,1.2);scene.add(model,camera);
  const distance=value=>{camera.position.set(0,.6,1.2+value);camera.updateMatrixWorld(true);};
  return{scene,model,camera,body,geometry,material,distance};
}
const settled=()=>new Promise(resolve=>setImmediate(resolve));

test('near car preserves authored geometry and materials without requesting LOD assets',()=>{
  const f=fixture();let requests=0;
  const lod=createCarDistanceLod({fullDetail:f.model,load:()=>{requests++;return new THREE.Group();}});
  f.distance(3);lod.update(f.camera);
  assert.equal(requests,0);assert.equal(lod.diagnostics().level,0);
  assert.equal(f.model.visible,true);assert.equal(f.body.geometry,f.geometry);assert.equal(f.body.material,f.material);
  lod.dispose();
});

test('middle distance loads once, retains full detail until ready and switches with hysteresis',async()=>{
  const f=fixture(),calls=[];let resolve;
  const reduced=new THREE.Group();
  const lod=createCarDistanceLod({fullDetail:f.model,load:url=>{calls.push(url);return new Promise(done=>{resolve=done;});}});
  f.distance(20);lod.update(f.camera);lod.update(f.camera);await settled();
  assert.deepEqual(calls,['/models/z31-master-lod1.glb']);assert.equal(f.model.visible,true);
  resolve({scene:reduced});await settled();lod.update(f.camera);
  assert.equal(lod.diagnostics().level,1);assert.equal(f.model.visible,false);assert.equal(reduced.visible,true);
  f.distance(14);lod.update(f.camera);assert.equal(lod.diagnostics().level,1);
  f.distance(13);lod.update(f.camera);assert.equal(lod.diagnostics().level,0);assert.equal(f.model.visible,true);
  assert.equal(f.body.geometry,f.geometry);assert.equal(f.body.material,f.material);
  lod.dispose();assert.equal(reduced.parent,null);
});

test('late far-tier download cannot replace the full-detail car after returning near',async()=>{
  const f=fixture(),calls=[];let resolve;
  const reduced=new THREE.Group();
  const lod=createCarDistanceLod({fullDetail:f.model,load:url=>{calls.push(url);return new Promise(done=>{resolve=done;});}});
  f.distance(40);lod.update(f.camera);await settled();
  assert.deepEqual(calls,['/models/z31-master-lod2.glb']);
  f.distance(2);lod.update(f.camera);resolve({scene:reduced});await settled();lod.update(f.camera);
  assert.equal(lod.diagnostics().level,0);assert.equal(f.model.visible,true);assert.equal(reduced.visible,false);
  f.distance(40);lod.update(f.camera);assert.equal(lod.diagnostics().level,2);
  f.body.visible=false;lod.setForceFull(true);lod.update(f.camera);
  assert.equal(lod.diagnostics().level,0);assert.equal(f.model.visible,true);assert.equal(f.body.visible,false);
  lod.dispose();
});

test('failed LOD downloads retain full geometry and throttle retries',async()=>{
  const f=fixture();let requests=0;
  const lod=createCarDistanceLod({fullDetail:f.model,load:()=>{requests++;throw new Error('LOD missing');}});
  f.distance(40);lod.update(f.camera);await settled();lod.update(f.camera);
  assert.equal(lod.diagnostics().level,0);assert.equal(f.model.visible,true);assert.equal(requests,1);
  assert.equal(lod.diagnostics().assets[1].error,'LOD missing');
  lod.dispose();
});
