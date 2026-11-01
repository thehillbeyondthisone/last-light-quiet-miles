import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createUnfoldingRibGeometry,collectUnfoldingAnchors,createUnfoldingCity} from '../src/z31/unfoldingCity.js';
import {createDmtJourney} from '../src/z31/dmtJourney.js';

function fixture({instanced=false}={}){
  const scene=new THREE.Scene(),frame=new THREE.Group(),city=new THREE.Group();scene.add(frame);frame.add(city);
  const material=new THREE.MeshStandardMaterial({color:0x767f85}),geometry=new THREE.BoxGeometry(12,24,12);
  if(instanced){
    const mesh=new THREE.InstancedMesh(geometry,material,8),matrix=new THREE.Matrix4();
    for(let i=0;i<8;i++){matrix.makeTranslation(i%2?-12:12,12,-20-Math.floor(i/2)*35);mesh.setMatrixAt(i,matrix);}
    city.add(mesh);
  }else for(let i=0;i<8;i++){
    const mesh=new THREE.Mesh(geometry,material);mesh.position.set(i%2?-12:12,12,-20-Math.floor(i/2)*35);city.add(mesh);
  }
  return {scene,frame,city,geometry,material,driveMap:{isDrivable:(x,z)=>Math.abs(x)<5&&z<0&&z>-200}};
}

test('architectural ribs have finite positions, thick undersides and rounded bevel normals',()=>{
  for(const angular of [false,true]){
    const geometry=createUnfoldingRibGeometry({angular});
    assert.ok(geometry.boundingBox.max.z-geometry.boundingBox.min.z>.2);
    assert.ok(geometry.boundingBox.max.y>1);
    assert.ok([...geometry.attributes.position.array].every(Number.isFinite));
    assert.ok([...geometry.attributes.normal.array].every(Number.isFinite));
    const normals=geometry.attributes.normal;let bevel=false;
    for(let i=0;i<normals.count;i++)if(Math.abs(normals.getZ(i))>.1&&Math.abs(normals.getZ(i))<.99)bevel=true;
    assert.ok(bevel,'bevel has geometric normals beyond the flat front and underside');geometry.dispose();
  }
});

test('real street-facing upper facades are registered, including every original instance transform',()=>{
  const plain=fixture(),instanced=fixture({instanced:true});
  const a=collectUnfoldingAnchors(plain),b=collectUnfoldingAnchors(instanced);
  assert.ok(a.length>=8);assert.equal(a.length,b.length);
  assert.ok(a.some(anchor=>anchor.x<0)&&a.some(anchor=>anchor.x>0),'opposing street facades remain distinct');
  for(const anchor of a){
    assert.ok(anchor.y>=8);assert.ok(Math.abs(anchor.x)>=6);
    assert.ok(anchor.nx*anchor.x<0,'anchor faces the street');
    assert.ok(b.some(other=>Math.hypot(anchor.x-other.x,anchor.y-other.y,anchor.z-other.z)<1e-6));
  }
});

test('dissolving nested geometry changes its silhouette without mutating authored batches or the seated pose',()=>{
  const road=fixture({instanced:true}),settings={values:{unfoldingCity:true,unfoldingIntensity:.9,dmtSpatial:true}};
  const authored=road.city.children[0],instanceMatrix=authored.instanceMatrix.array.slice();
  const effect=createUnfoldingCity({road,settings}),state={x:0,z:0,heading:0,roadHeight:0,ignition:true,speed:70};
  const before={...state};
  for(let i=0;i<100;i++)effect.update(state,.05,i*.05,{gate:1,energy:.8,bass:.7});
  const info=effect.diagnostics();assert.ok(info.ribs>=16);assert.ok(info.amount>.5);
  assert.ok(info.peakHeight>15);assert.equal(info.extraPasses,0);assert.equal(info.extraRenderTargets,0);
  assert.equal(effect.root.userData.collisionHeightIgnore,true);
  assert.ok(effect.meshes.every(mesh=>!mesh.material.depthWrite&&mesh.material.transparent&&mesh.userData.collisionHeightIgnore));
  assert.equal(authored.geometry,road.geometry);assert.equal(authored.material,road.material);
  assert.deepEqual(authored.instanceMatrix.array,instanceMatrix);assert.deepEqual(state,before);
  const first=effect.meshes[0].instanceMatrix.array.slice();
  for(let i=0;i<60;i++)effect.update(state,.05,5+i*.05,{gate:1,energy:.9,bass:.9});
  assert.notDeepEqual(effect.meshes[0].instanceMatrix.array,first,'slow unfolding moves real instance geometry');
  effect.dispose();assert.equal(effect.root.parent,null);
});

test('shared DMT morphology changes actual chambers; quality and off states remove geometric work',()=>{
  const road=fixture(),settings={values:{unfoldingCity:true,unfoldingIntensity:.75,dmtSpatial:true,dmtMode:true,dmtEvolution:'hold',dmtIntensity:1}};
  const journey=createDmtJourney({settings});
  const effect=createUnfoldingCity({road,settings,visionJourney:journey,profile:{unfoldingCityCount:12,unfoldingCityDistance:210,unfoldingCityLowDistance:60}});
  for(let i=0;i<120;i++){journey.update(.05);effect.update({},.05,i*.05);}
  assert.equal(effect.diagnostics().sharedDmtClock,true);assert.ok(effect.diagnostics().spatial>.9);
  const full=effect.diagnostics().ribs;
  effect.setQuality(true);effect.update({},.05,7);
  assert.ok(effect.diagnostics().ribs<full);assert.equal(effect.diagnostics().layers,2);
  settings.values.unfoldingCity=false;settings.values.dmtSpatial=false;
  for(let i=0;i<200;i++)effect.update({},.05,8+i*.05);
  assert.equal(effect.diagnostics().amount,0);assert.equal(effect.diagnostics().ribs,0);
  assert.ok(effect.meshes.every(mesh=>mesh.count===0));
  assert.equal(road.city.children.length,8,'turning it off restores the original scene exactly');effect.dispose();
});

test('the architecture master switch and zero intensity gate geometry while the shared DMT experience continues',()=>{
  const road=fixture(),settings={values:{unfoldingCity:true,unfoldingIntensity:.75,dmtSpatial:true,dmtMode:true,dmtEvolution:'hold',dmtIntensity:1}};
  const journey=createDmtJourney({settings}),effect=createUnfoldingCity({road,settings,visionJourney:journey});
  const advance=()=>{for(let i=0;i<220;i++){journey.update(.05);effect.update({},.05);}};
  advance();assert.ok(effect.diagnostics().ribs>0);assert.ok(effect.diagnostics().spatial>.9);
  const beforeSwitch=journey.uniforms.clock.value;
  settings.values.unfoldingCity=false;advance();
  assert.equal(effect.diagnostics().amount,0);assert.equal(effect.diagnostics().ribs,0);
  assert.ok(journey.uniforms.clock.value>beforeSwitch,'turning off geometry leaves the shared experience clock running');
  assert.ok(journey.uniforms.amount.value>.9,'the ordinary DMT surface and sky experience continues');
  settings.values.unfoldingCity=true;settings.values.unfoldingIntensity=.75;advance();
  assert.ok(effect.diagnostics().ribs>0);
  settings.values.unfoldingIntensity=0;advance();
  assert.equal(effect.diagnostics().amount,0);assert.equal(effect.diagnostics().ribs,0);
  assert.ok(effect.diagnostics().spatial>.9);effect.dispose();
});

test('upper ribs peel outward from their source facade and selection spends the pool in the windshield',()=>{
  const road=fixture(),settings={values:{unfoldingCity:true,unfoldingIntensity:1,dmtSpatial:true,dmtMode:true,dmtEvolution:'hold',dmtIntensity:1}};
  const effect=createUnfoldingCity({road,settings,profile:{unfoldingCityCount:5}});
  for(let i=0;i<180;i++)effect.update({},.05,i*.05,{gate:1,energy:1});
  const selected=effect.diagnostics().selectedFacades;
  assert.ok(selected.length>0&&selected.length<=5);
  assert.ok(selected.every(item=>item.depth>Math.max(20,item.worldY*2.2)&&Math.abs(item.side)<item.depth*.9));
  const anchor=effect.anchors.find(item=>item.x===selected[0].x&&item.y===selected[0].y&&item.z===selected[0].z);
  const matrix=new THREE.Matrix4();effect.meshes[0].getMatrixAt(0,matrix);
  const foot=new THREE.Vector3(0,0,0).applyMatrix4(matrix),top=new THREE.Vector3(0,1,0).applyMatrix4(matrix);
  const normal=new THREE.Vector3(anchor.nx,0,anchor.nz);
  assert.ok(top.clone().sub(foot).dot(normal)>.2,'positive local X tilt peels the upper arch toward the street, out of the original wall');
  assert.ok(top.y>6&&foot.y>6,'upper architecture preserves the driving clearance');
  effect.dispose();
});
