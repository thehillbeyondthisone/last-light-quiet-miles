import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Box3,Triangle,Vector3} from 'three/webgpu';
import {createYokohamaLayout,sampleYokohamaRoute} from '../src/z31/yokohama/route.js';
import {unpackSkyline} from '../src/z31/yokohama/skyline.js';
import {CLOCK,clockAngle} from '../src/z31/yokohama/cosmoClock.js';
import {facadeMaterial} from '../src/z31/yokohama/nightFacade.js';

const metadata=JSON.parse(await readFile(new URL('../public/yokohama/skyline.json',import.meta.url)));
const bytes=await readFile(new URL('../public/yokohama/skyline.bin',import.meta.url));
const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
const map=JSON.parse(await readFile(new URL('../src/z31/yokohama/map.json',import.meta.url)));

test('local FY2024 tiles decode deterministically and reject a partial model before suppressing OSM',()=>{
  assert.equal(metadata.sha256,createHash('sha256').update(bytes).digest('hex'));
  const model=unpackSkyline(metadata,buffer);
  assert.equal(model.tiles,22);
  assert.ok(model.buildings.length>=450);
  assert.ok(model.triangles<60000);
  assert.ok([...model.replaced].every(id=>map.buildings.some(b=>b.id===id)));
  assert.throws(()=>unpackSkyline(metadata,buffer.slice(0,-18)),/Incomplete/);
  for(const b of model.buildings){
    const geometry=model.geometry(b);
    assert.ok(geometry.attributes.normal.array.every(Number.isFinite));
    geometry.computeBoundingBox();
    assert.ok(Math.abs(geometry.boundingBox.max.y-b.peak[1])<.06);
    geometry.dispose();
  }
});

test('Landmark Tower matches the independent OSM position and height without a second extrusion',()=>{
  const tower=map.pois.find(p=>p.type==='landmark-tower');
  const model=unpackSkyline(metadata,buffer);
  const tallest=model.buildings.reduce((a,b)=>a.peak[1]>b.peak[1]?a:b);
  assert.ok(model.replaced.has(tower.id));
  assert.ok(Math.hypot(tallest.x-tower.x,tallest.z-tower.z)<8);
  assert.ok(Math.abs(tallest.peak[1]-tower.height)<2);
  for(const p of map.pois.filter(p=>p.type==='red-brick')){
    assert.ok(model.replaced.has(p.id));
    assert.ok(model.buildings.some(b=>Math.hypot(b.x-p.x,b.z-p.z)<38));
  }
});

test('the packed building triangles and mapped tree trunks clear the car along the entire loop',async()=>{
  const layout=createYokohamaLayout(map),model=unpackSkyline(metadata,buffer);
  const trees=JSON.parse(await readFile(new URL('../src/z31/yokohama/treePositions.json',import.meta.url)));
  assert.ok(trees.positions.length>350);
  const poses=Array.from({length:Math.ceil(layout.length)},(_,i)=>sampleYokohamaRoute(layout,i));
  // Same vehicle envelope as the OSM validation. Transform nearby triangles
  // into each car's local frame to test actual walls, roofs and overhangs.
  const body=new Box3(new Vector3(-.95,0,-2.3),new Vector3(.95,2.2,2.3));
  const triangle=new Triangle(),corners=[triangle.a,triangle.b,triangle.c];
  for(const b of model.buildings){
    const g=model.geometry(b),vertices=g.getAttribute('position');
    g.computeBoundingBox();
    const {min,max}=g.boundingBox;
    for(const p of poses){
      if(p.x<min.x-2.5||p.x>max.x+2.5||p.z<min.z-2.5||p.z>max.z+2.5)continue;
      const c=Math.cos(p.heading),s=Math.sin(p.heading);
      for(let i=0;i<vertices.count;i+=3){
        for(let j=0;j<3;j++){
          const x=vertices.getX(i+j)-p.x,z=vertices.getZ(i+j)-p.z;
          corners[j].set(x*c-z*s,vertices.getY(i+j)-p.y,x*s+z*c);
        }
        assert.ok(!body.intersectsTriangle(triangle),b.id+' obstructs the driving line');
      }
    }
    g.dispose();
  }
  for(const [x,z] of trees.positions){
    assert.ok(Number.isFinite(x)&&Number.isFinite(z));
    assert.ok(!poses.some(p=>(x-p.x)**2+(z-p.z)**2<1.5**2),'a tree trunk obstructs the lane');
  }
});

test('the wheel has sixty evenly spaced cabins and one turn per fifteen minutes',()=>{
  assert.equal(CLOCK.cars,60);
  assert.equal(CLOCK.height,112.5);
  assert.equal(CLOCK.radius,50);
  assert.ok(Math.abs(clockAngle(900)-Math.PI*2)<1e-8);
});

test('the generated night facades support the three mapped finishes',()=>{
  for(const kind of ['glass','stone','brick']){
    const material=facadeMaterial(kind);
    assert.ok(material.isNodeMaterial&&material.emissiveNode&&material.roughnessNode);
    material.dispose();
  }
});
