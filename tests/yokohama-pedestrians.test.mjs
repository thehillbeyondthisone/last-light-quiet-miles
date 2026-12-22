import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import {createPedestrians} from '../src/z31/yokohama/pedestrians.js';
import {createYokohamaLayout,sampleYokohamaRoute} from '../src/z31/yokohama/route.js';
import {ribbonGeometry} from '../src/z31/yokohama/geometry.js';

const json=async name=>JSON.parse(await readFile(new URL('../src/z31/yokohama/'+name+'.json',import.meta.url)));
const map=await json('map'),trees=await json('treePositions');
const layout=createYokohamaLayout(map),bridge=layout.internationalBridge;
const roads=map.roads.map(bridge.gradeRoad);
function fixture(){
  const city=new THREE.Group();
  const people=createPedestrians({city,roads,bridge});
  return {city,people,state:{...sampleYokohamaRoute(layout,bridge.stations.midspan),rain:true}};
}

test('the footpaths sit on rendered paving and the two bridge sidewalks, clear of traffic and tree trunks',()=>{
  const {people}=fixture();
  const pavement=new THREE.Mesh(ribbonGeometry(roads,{widthScale:1.32,height:-.055}),new THREE.MeshBasicMaterial());
  const slab=bridge.createScenery().getObjectByName('International Bridge / slab');
  const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  const ways=new Set(),decks=new Set();
  for(let i=0;i<8;i++){
    people.update(layout.spawn,27);
    for(let d=0;d<layout.length;d+=140){
      people.update(sampleYokohamaRoute(layout,d),0);
      for(const p of people.diagnostics().walkers){
        ways.add(p.way);
        if(p.bridge)decks.add(p.way);
        ray.ray.origin.set(p.x,p.y+1,p.z);
        const [hit]=ray.intersectObject(p.bridge?slab:pavement);
        assert.ok(hit&&Math.abs(hit.point.y-p.y)<.025,'floating on OSM '+p.way);
        assert.ok(!trees.positions.some(([x,z])=>(p.x-x)**2+(p.z-z)**2<.72**2));
        assert.ok(!layout.samples.some(s=>(s.x-p.x)**2+(s.z-p.z)**2<1.75**2));
      }
    }
  }
  assert.ok(ways.size>=14);
  assert.deepEqual(decks,new Set([25831182,25758205]));
});

test('walkers step on alternating feet and fold their umbrellas when the rain stops',()=>{
  const {people,state,city}=fixture();
  people.update(state,0);
  const boots=city.getObjectByName('Yokohama / shoes'),shade=city.getObjectByName('Yokohama / rain umbrellas');
  const pos=new THREE.Vector3(),m=new THREE.Matrix4();
  function heightOfFoot(i){boots.getMatrixAt(i,m);return pos.setFromMatrixPosition(m).y;}
  let left=false,right=false;
  for(let i=0;i<20;i++){
    people.update(state,.08);
    const a=heightOfFoot(0),b=heightOfFoot(1),ground=people.diagnostics().walkers[0].y;
    assert.ok(Math.abs(Math.min(a,b)-ground-.085)<.012,'one boot stays planted on the deck');
    const diff=a-b;
    left ||=diff>.05;right ||=diff<-.05;
  }
  assert.ok(left&&right);
  shade.getMatrixAt(0,m);
  assert.ok(m.elements[5]>.8&&m.determinant()>.6);
  state.rain=false;
  people.update(state,.5);
  const transition=people.diagnostics();
  assert.ok(transition.umbrellaOpen>0&&transition.umbrellaOpen<1);
  people.update(state,.8);
  shade.getMatrixAt(0,m);
  assert.equal(people.diagnostics().umbrellaOpen,0);
  assert.ok(m.elements[5]<-.8&&m.determinant()<.015);
  state.rain=true;people.update(state,1.2);
  assert.equal(people.diagnostics().umbrellaOpen,1);
});

test('instancing budgets, reduced range and exclusion from rain-height capture',()=>{
  const {people,state,city}=fixture();
  people.update(state,.25);
  const full=people.diagnostics();
  assert.equal(full.mappedPaths,20);
  assert.ok(full.visible>=3&&full.drawCalls<=5&&full.additionalRenderTargets===0);
  let triangles=0;
  city.traverse(o=>{
    if(!o.isMesh)return;
    assert.ok(o.isInstancedMesh&&o.userData.collisionHeightIgnore);
    assert.ok(o.count<=o.instanceMatrix.count);
    assert.ok(o.instanceMatrix.array.every(Number.isFinite));
    assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));
    triangles+=o.count*o.geometry.index.count/3;
  });
  assert.ok(triangles<4000*full.visible);
  people.setQuality(true);people.update(state,.25);
  const reduced=people.diagnostics();
  assert.ok(reduced.low&&reduced.visible<=full.visible);
  assert.ok(reduced.walkers.every(p=>Math.hypot(p.x-state.x,p.z-state.z)<=70));
  people.update({...state,x:state.x+3000},.2);
  assert.equal(people.diagnostics().visible,0);
  assert.equal(city.children[0].visible,false);
});
