import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createJourneyLayout} from '../src/z31/journeyLayout.js';

// The drive map checks road boundaries, so imported scenery needs an independent
// geometry check. Sweep a vehicle-height prism through both lanes of each ramp.
const bytes=await readFile(new URL('../public/journey/journey-scenery.glb',import.meta.url));
const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
scene.updateMatrixWorld(true);
const highway=createJourneyLayout().segments.find(segment=>segment.id==='highway');

function intersections(samples,halfWidth){
  const points=samples.map(p=>({...p,c:Math.cos(p.heading),s:Math.sin(p.heading)}));
  const envelope=new THREE.Box3(new THREE.Vector3(-halfWidth,.35,-2.6),new THREE.Vector3(halfWidth,2.2,2.6));
  const triangle=new THREE.Triangle(),local=new THREE.Triangle(),hits=new Set();
  scene.traverse(mesh=>{
    if(!mesh.isMesh||mesh.userData.distantScenery)return;
    const position=mesh.geometry.attributes.position,index=mesh.geometry.index;
    const count=index?.count??position.count;
    for(let i=0;i<count;i+=3){
      for(const [j,vertex] of [triangle.a,triangle.b,triangle.c].entries())vertex.fromBufferAttribute(position,index?index.getX(i+j):i+j).applyMatrix4(mesh.matrixWorld);
      const minX=Math.min(triangle.a.x,triangle.b.x,triangle.c.x),maxX=Math.max(triangle.a.x,triangle.b.x,triangle.c.x);
      const minY=Math.min(triangle.a.y,triangle.b.y,triangle.c.y),maxY=Math.max(triangle.a.y,triangle.b.y,triangle.c.y);
      const minZ=Math.min(triangle.a.z,triangle.b.z,triangle.c.z),maxZ=Math.max(triangle.a.z,triangle.b.z,triangle.c.z);
      for(const p of points){
        if(p.x<minX-halfWidth-3||p.x>maxX+halfWidth+3||p.z<minZ-halfWidth-3||p.z>maxZ+halfWidth+3||p.y+2.2<minY||p.y+.35>maxY)continue;
        local.copy(triangle);
        for(const v of [local.a,local.b,local.c]){const dx=v.x-p.x,dz=v.z-p.z;v.set(dx*p.c-dz*p.s,v.y-p.y,dx*p.s+dz*p.c);}
        if(envelope.intersectsTriangle(local))hits.add(`${mesh.name} at ${p.distance} m`);
      }
    }
  });
  return [...hits];
}

test('the rising on-ramp clears imported scenery across the full road width',()=>{
  const samples=highway.samples.filter(p=>p.distance>=36&&p.distance<=300);
  assert.deepEqual(intersections(samples,highway.width/2),[]);
});

test('both driving lanes remain clear on the descending off-ramp',()=>{
  const samples=highway.samples.filter(p=>p.distance>=highway.length-430&&p.distance<=highway.length-35);
  assert.deepEqual(intersections(samples,4.35),[]);
});
