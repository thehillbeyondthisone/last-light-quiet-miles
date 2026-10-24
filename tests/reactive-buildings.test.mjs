import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three/webgpu';
import {createReactiveBuildings,planReactiveBuildings,planFacadeRetrofits} from '../src/z31/reactiveBuildings.js';

function street(){
  const resolution=256,cell=.5,size=128,center={x:0,z:-40},grid=new Uint8Array(resolution*resolution).fill(5);
  for(let j=0;j<resolution;j++)for(let i=0;i<resolution;i++){
    const x=-size/2+(i+.5)*cell,z=center.z-size/2+(j+.5)*cell,middle=3*Math.sin(z/25);
    if(Math.abs(x-middle)<6&&z<15&&z>-98)grid[j*resolution+i]=4;
  }
  return {resolution,cell,size,center,grid};
}
function verifyClearance(map){
  const plans=planReactiveBuildings(map),{resolution:n,cell,size,center,grid}=map;
  assert.ok(plans.length>=6);assert.equal(new Set(plans.map(p=>p.type)).size,3);
  for(const plan of plans)for(let j=0;j<n;j++){
    const z=center.z-size/2+(j+.5)*cell;
    if(Math.abs(z-plan.z)>plan.length/2)continue;
    for(let i=0;i<n;i++)if(grid[j*n+i]===4){
      const min=center.x-size/2+i*cell,max=min+cell;
      assert.ok(plan.side<0?plan.x<=min-.6:plan.x>=max+.6,'whole building footprint stays beyond every drivable row, including bends');
    }
  }
}
test('all three silhouettes sit outside the full collision corridor',()=>verifyClearance(street()));
const actualPath=new URL('../evidence/cruise-map.json',import.meta.url);
test('original alley building plans preserve every reachable cell',{skip:!fs.existsSync(actualPath)},()=>{
  const map=JSON.parse(fs.readFileSync(actualPath,'utf8'));map.grid=gunzipSync(Buffer.from(map.grid,'base64'));verifyClearance(map);
});

test('merged building geometry follows the same inverse car pose as the alley',()=>{
  const scene=new THREE.Scene(),frame=new THREE.Group();frame.position.set(34,-5,18);frame.rotation.y=1.349;scene.add(frame);
  const city=createReactiveBuildings({road:{frame,driveMap:street()}});scene.updateMatrixWorld(true);
  const identity=new THREE.Matrix4();city.group.matrixWorld.elements.forEach((v,i)=>assert.ok(Math.abs(v-identity.elements[i])<1e-10,'initial vertices are in drive-map route space'));
  const base=frame.matrix.clone(),motion=new THREE.Matrix4().makeRotationY(-.3).multiply(new THREE.Matrix4().makeTranslation(-4,0,25));
  frame.matrix.multiplyMatrices(motion,base).decompose(frame.position,frame.quaternion,frame.scale);scene.updateMatrixWorld(true);
  city.group.matrixWorld.elements.forEach((v,i)=>assert.ok(Math.abs(v-motion.elements[i])<1e-10));
  const d=city.diagnostics();assert.equal(d.draws,3);assert.equal(d.extraPasses,0);assert.equal(d.extraRenderTargets,0);assert.ok(d.windowCells>3000);
  for(const mesh of city.group.children)assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  city.dispose();assert.equal(frame.children.length,0);
});

test('frequency columns upload independently within the quality budget and obey all intensity gates',()=>{
  const settings={values:{intensity:2,buildingIntensity:1.5,equalizerHeight:.75}},city=createReactiveBuildings({road:{frame:new THREE.Group(),driveMap:street()},settings,profile:{reactiveCityUpdateHz:30,reactiveCityLowUpdateHz:10}});
  const spectrum=Float32Array.from({length:16},(_,i)=>i/15);
  city.update({},1/60,{spectrum,gate:1,bass:.6,beat:.9,drop:.5,hue:.4});assert.equal(city.diagnostics().spectrumUploads,0);
  city.update({},1/60,{spectrum,gate:1,bass:.6,beat:.9,drop:.5,hue:.4});assert.equal(city.diagnostics().spectrumUploads,1);
  assert.equal(city.spectrumTexture.image.data[0],0);assert.equal(city.spectrumTexture.image.data[15*4],255);
  assert.equal(city.uniforms.intensity.value,3);assert.equal(city.uniforms.height.value,.75);assert.equal(city.uniforms.hue.value,.4);
  settings.values.intensity=0;city.update({},.05,{spectrum,gate:1});assert.equal(city.uniforms.intensity.value,0);
  city.setQuality(true);const uploads=city.diagnostics().spectrumUploads;
  for(let i=0;i<60;i++)city.update({},1/60,{spectrum,gate:1});assert.ok(city.diagnostics().spectrumUploads-uploads<=11);
  assert.equal(city.uniforms.distance.value,55);assert.equal(city.diagnostics().low,true);
  city.update({},.05,{});assert.equal(city.diagnostics().active,false);assert.equal(city.uniforms.gate.value,0);
  settings.values.reactiveBuildings=false;city.update({},.05,{spectrum,gate:1});assert.equal(city.group.visible,false);assert.equal(city.uniforms.gate.value,0);
  city.dispose();
});

test('missing city and invalid audio inputs stay finite',()=>{
  const city=createReactiveBuildings();city.update({},NaN,{spectrum:[NaN],gate:Infinity,hue:NaN});
  assert.equal(city.diagnostics().buildings,0);assert.equal(city.diagnostics().draws,0);assert.equal(city.uniforms.gate.value,0);assert.equal(city.uniforms.hue.value,0);city.dispose();
});

test('visible window retrofits mount in front of original walls above the car clearance',()=>{
  const frame=new THREE.Group(),city=new THREE.Group();frame.add(city);
  const masonry=new THREE.MeshStandardMaterial({name:'Black Painted Plaster'});
  // Upper walls project inside the ground-level drive-map boundary.
  for(const x of [-7,7]){const mesh=new THREE.Mesh(new THREE.BoxGeometry(.8,16,130),masonry);mesh.position.set(x,8,-40);city.add(mesh);}
  const sign=new THREE.Mesh(new THREE.BoxGeometry(.2,10,130),new THREE.MeshStandardMaterial({name:'sign pink'}));sign.position.set(4,8,-40);city.add(sign);
  const road={frame,city,driveMap:street()},plans=planReactiveBuildings(road.driveMap),panels=planFacadeRetrofits(road,plans);
  assert.ok(panels.length>=96,'long readable window blocks rather than a hidden roof patch');
  assert.equal(new Set(panels.map(p=>p.type)).size,3);
  for(const panel of panels){assert.ok(panel.base>2.2);assert.ok(Math.abs(panel.x-panel.wallX)>.15);assert.ok(panel.side*panel.x<panel.side*panel.wallX);assert.ok(Math.abs(panel.wallX)>6.5,'signs are not used as mounting surfaces');}
  const buildings=createReactiveBuildings({road});
  const windows=buildings.group.children.find(mesh=>mesh.name==='Frequency windows'),coordinates=windows.geometry.attributes.uv;
  assert.ok(Array.from(coordinates.array).some((v,i)=>i%2===0&&Math.abs(v-1/16)<1e-8),'independent mounted strips retain their global 16-column FFT UV');
  assert.equal(buildings.diagnostics().draws,3);assert.equal(buildings.diagnostics().facadeRetrofitColumns,panels.length);buildings.dispose();
});
