import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import {ribbonGeometry} from '../src/z31/yokohama/geometry.js';
import {createYokohamaLayout,createYokohamaDriveMap} from '../src/z31/yokohama/route.js';

const data=JSON.parse(await readFile(new URL('../src/z31/yokohama/map.json',import.meta.url),'utf8'));
const layout=createYokohamaLayout(data);
const bridge=layout.internationalBridge;
const map=createYokohamaDriveMap(layout);
const scenery=bridge.createScenery();
scenery.updateMatrixWorld(true);
const down=new THREE.Vector3(0,-1,0);
const roadwayIds=[25831182,25758205];

function cast(objects,origin,direction) {
  return new THREE.Raycaster(origin,direction).intersectObjects(objects,true);
}

test('the wet road mesh, physical surface and smooth approach meet on both mapped bridge decks', () => {
  const ids=[...roadwayIds,220878903,36114181,36114184,328071944];
  const roads=ids.map(id=>bridge.gradeRoad(data.roads.find(r=>r.id===id)));
  const asphalt=new THREE.Mesh(ribbonGeometry(roads,{height:.025,surface:true}),new THREE.MeshBasicMaterial());
  asphalt.updateMatrixWorld(true);
  let highest=0, flat=false, climbed=false, descended=false;
  for (const id of ids) {
    const segment=layout.segments.find(s=>s.id==='road-'+id);
    // Each open ribbon terminates at an edge. Test its interior triangles by
    // raycast, then compare the exact shared endpoint vertices below.
    for (const p of segment.samples.slice(1,-1)) {
      const height=map.sample(p.x,p.z,{segmentId:segment.id,y:p.y}).y;
      const [hit]=cast([asphalt],new THREE.Vector3(p.x,15,p.z),down);
      assert.ok(hit,`OSM ${id} has no upward-facing wet road under the car at ${p.distance} m`);
      assert.ok(hit.face.normal.y>.98);
      assert.ok(Math.abs(hit.point.y-height-.025)<.035,`vehicle/mesh mismatch on OSM ${id}`);
      highest=Math.max(highest,height);
      flat ||= height===0;
      climbed ||= p.pitch>.025;
      descended ||= p.pitch<-.025;
      assert.ok(Math.abs(p.pitch)<.075);
    }
  }
  for (const road of roads.slice(0,2)) {
    for (const endpoint of [road.points[0],road.points.at(-1)]) {
      const join=roads.slice(2).flatMap(r=>[r.points[0],r.points.at(-1)])
        .find(p=>Math.hypot(p[0]-endpoint[0],p[1]-endpoint[1])<.01);
      assert.ok(join);
      assert.equal(join[2],endpoint[2]);
    }
  }
  assert.ok(highest>4 && flat && climbed && descended);
  assert.ok(bridge.stations.approach<bridge.stations.entry && bridge.stations.entry<bridge.stations.midspan && bridge.stations.midspan<bridge.stations.exit);
  asphalt.geometry.dispose();
  asphalt.material.dispose();
});

test('the concrete under cross streets stays below the graded pavement on the approaches',()=>{
  const vertices=scenery.getObjectByName('International Bridge / slab').geometry.getAttribute('position');
  let checks=0;
  for(let i=0;i<vertices.count;i++){
    const grade=bridge.elevation(vertices.getX(i),vertices.getZ(i));
    if(grade<.1||grade>3.8||vertices.getY(i)<0)continue;
    assert.ok(vertices.getY(i)<grade-.055,'a support slab protrudes through the pavement');
    checks++;
  }
  assert.ok(checks>50);
});

test('both spans have open vehicle clearances, upward-facing sidewalks, and railings below the eye line', () => {
  const rail=scenery.getObjectByName('International Bridge / rail');
  const slab=scenery.getObjectByName('International Bridge / slab');
  const girder=scenery.getObjectByName('International Bridge / girder');
  const centers=[];
  for (const id of roadwayIds) {
    const segment=layout.segments.find(s=>s.id==='road-'+id);
    const p=segment.samples[Math.floor(segment.samples.length/2)];
    centers.push(p);
    const outward=new THREE.Vector3(-Math.cos(p.heading),0,Math.sin(p.heading));
    const pos=(offset,y)=>new THREE.Vector3(p.x,p.y+y,p.z).addScaledVector(outward,offset);
    const [deck]=cast([girder],pos(0,5),down);
    assert.ok(deck && Math.abs(deck.point.y-p.y+.075)<.02 && deck.face.normal.y>.995);
    for(const offset of [-3.83,6]) {
      const [curb]=cast([slab],pos(offset,5),down);
      assert.ok(curb && curb.point.y>p.y+.055 && curb.face.normal.y>.995);
    }
    for (const [direction,clearance,height] of [[-1,4.10,.83],[1,8.20,1.06]]) {
      const normal=outward.clone().multiplyScalar(direction);
      const [hit]=cast([rail],pos(0,height),normal);
      assert.ok(hit && Math.abs(hit.distance-clearance)<.22,'continuous handrail outside the driving surface');
      const eyeHits=cast([rail],pos(0,1.15),normal);
      assert.ok(eyeHits.every(h=>h.distance>clearance+.5));
    }
    assert.ok(cast([rail],pos(-.86,2),down).length===0);
    assert.ok(cast([rail],pos(.86,2),down).length===0);
  }
  const [a,b]=centers;
  const between=new THREE.Vector3((a.x+b.x)/2,20,(a.z+b.z)/2);
  assert.equal(cast([scenery],between,down).length,0,'the canal opening between carriageways is unobstructed');
});
