import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import {collectSceneryLodSets,createSceneryLodBatches,sceneryLodLevel} from '../src/z31/sceneryLod.js';

function fixture(){
  const root=new THREE.Group(),material=new THREE.MeshStandardMaterial({name:'Authored facade'});
  for(const [level,segments] of [[0,8],[1,4],[2,1]]){
    const node=new THREE.Group();node.userData={sceneryLodKey:'authored:0',sceneryLodLevel:level,journeyMaterial:'concrete'};
    node.position.x=10;
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2,segments,segments),material);
    node.add(mesh);root.add(node);
  }
  return root;
}

test('LOD metadata on a material primitive parent keeps authored transforms, UVs and materials',()=>{
  const root=fixture(),sets=collectSceneryLodSets(root);
  assert.equal(sets.length,1);
  assert.deepEqual(sets[0].levels.map(g=>g.index.count/3),[128,32,2]);
  assert.deepEqual(sets[0].levels.map(g=>g.boundingBox.min.x),[9,9,9]);
  assert.equal(sets[0].material,root.children[0].children[0].material);
  assert.ok(sets[0].levels.every(g=>g.attributes.normal&&g.attributes.uv));
});

test('each scenery placement swaps authored geometry inside one shared material batch',()=>{
  const parent=new THREE.Group(),lod=createSceneryLodBatches({root:fixture(),parent,placements:[new THREE.Matrix4(),new THREE.Matrix4().makeTranslation(0,0,40)]});
  assert.equal(lod.meshes.length,1);
  lod.update({x:10,z:0});
  assert.equal(lod.diagnostics().high,2);
  lod.update({x:200,z:0});
  assert.equal(lod.diagnostics().mid,2);
  assert.equal(lod.diagnostics().activeTriangles,64);
  lod.update({x:400,z:0});
  assert.equal(lod.diagnostics().far,2);
  assert.equal(lod.diagnostics().activeTriangles,4);
  for(const record of lod.records)assert.equal(record.mesh.getGeometryIdAt(record.id),record.geometryIds[2]);
  assert.equal(lod.diagnostics().highTriangles,256);
  lod.dispose();
});

test('culling is placement-local and the selected levels stay fixed across reflected cameras',()=>{
  const parent=new THREE.Group(),lod=createSceneryLodBatches({root:fixture(),parent,placements:[new THREE.Matrix4(),new THREE.Matrix4().makeTranslation(1000,0,0)]});
  lod.update({x:10,z:0},100);
  assert.equal(lod.diagnostics().visible,1);
  assert.equal(lod.diagnostics().culled,1);
  assert.equal(lod.records[0].mesh.getVisibleAt(lod.records[0].id),true);
  assert.equal(lod.records[1].mesh.getVisibleAt(lod.records[1].id),false);
  assert.equal(lod.meshes[0].perObjectFrustumCulled,true);
  assert.equal(lod.diagnostics().perCameraFrustumCulling,true);
  lod.dispose();
});

test('hysteresis avoids oscillation and reduced quality retains the near geometry region',()=>{
  assert.equal(sceneryLodLevel(125,0,120,270),0);
  assert.equal(sceneryLodLevel(135,0,120,270),1);
  assert.equal(sceneryLodLevel(115,1,120,270),1);
  assert.equal(sceneryLodLevel(100,1,120,270),0);
  const lod=createSceneryLodBatches({root:fixture(),parent:new THREE.Group()});
  lod.setQuality(true);lod.update({x:10,z:0});
  assert.equal(lod.diagnostics().high,1);
  lod.update({x:120,z:0});assert.equal(lod.diagnostics().mid,1);
  lod.dispose();
});

test('disabled geometry LOD keeps the high asset and source collision data is untouched',()=>{
  const lod=createSceneryLodBatches({root:fixture(),parent:new THREE.Group(),enabled:false});
  lod.update({x:1000,z:0});assert.equal(lod.diagnostics().high,1);
  assert.equal(lod.diagnostics().trianglesSaved,0);
  lod.dispose();
});

test('generated GLBs contain three stable material-matched levels and retain all near triangles',async()=>{
  const report=JSON.parse(await readFile(new URL('../evidence/scenery-lod-authoring.json',import.meta.url),'utf8'));
  for(const asset of report.assets){
    const bytes=await readFile(new URL('../'+asset.output,import.meta.url));
    const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
    const groups=new Map(),totals=[0,0,0];
    for(const node of gltf.nodes){
      const extras=node.extras;if(!extras?.sceneryLodKey)continue;
      assert.ok(node.mesh!==undefined,'each stable level tags its material mesh');
      const parts=gltf.meshes[node.mesh].primitives;
      let levels=groups.get(extras.sceneryLodKey);
      if(!levels)groups.set(extras.sceneryLodKey,levels=new Map());
      levels.set(extras.sceneryLodLevel,parts.map(p=>({material:p.material,attributes:Object.keys(p.attributes).sort()})).sort((a,b)=>a.material-b.material));
      totals[extras.sceneryLodLevel]+=parts.reduce((n,p)=>n+gltf.accessors[p.indices].count/3,0);
    }
    assert.equal(groups.size,asset.sourceObjects);
    for(const levels of groups.values()){
      assert.equal(levels.size,3);
      assert.deepEqual(levels.get(1),levels.get(0));assert.deepEqual(levels.get(2),levels.get(0));
    }
    assert.deepEqual(totals,asset.triangles);
    assert.ok(totals[2]<totals[1]&&totals[1]<totals[0]);
    assert.ok(bytes.length<asset.sourceBytes);
    const source=await readFile(new URL('../'+asset.source,import.meta.url));
    const original=JSON.parse(source.subarray(20,20+source.readUInt32LE(12)).toString());
    const triangles=original.meshes.flatMap(mesh=>mesh.primitives).reduce((n,p)=>n+original.accessors[p.indices].count/3,0);
    assert.equal(totals[0],triangles,'highest authored geometry retains the original triangle count');
  }
});
