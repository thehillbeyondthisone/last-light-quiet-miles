import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import {createYokohamaLayout,sampleYokohamaRoute} from '../src/z31/yokohama/route.js';
import {createIntersections,planIntersections} from '../src/z31/yokohama/intersections.js';
import {ribbonGeometry} from '../src/z31/yokohama/geometry.js';

const mapData=JSON.parse(await readFile(new URL('../src/z31/yokohama/map.json',import.meta.url),'utf8'));
const layout=createYokohamaLayout(mapData);
const plan=planIntersections(mapData,layout);

test('the Yokohama crossings use route nodes and keep the original lamp and lane paint clear',()=>{
  assert.equal(plan.crossings.length,28);
  assert.equal(plan.signals.length,16);
  assert.equal(new Set(plan.crossings.map(p=>p.id)).size,plan.crossings.length);
  for(const p of plan.crossings){
    const i=mapData.route.nodeIds.indexOf(p.id);
    assert.deepEqual(mapData.route.points[i],[p.x,p.z]);
    assert.ok(plan.excludes(p)&&plan.excludes(p.local(0,3.35)));
    const s=mapData.route.segments.find(s=>i>=s.startIndex&&i<=s.endIndex);
    assert.equal(p.half*2,s.width);
    if(p.stopWidth)assert.equal(p.stopWidth,s.oneway==='yes'?s.width:s.width/2);
  }
  assert.ok(layout.centerlineSamples.filter(p=>!plan.excludes(p)).length>1100);
  assert.ok(!plan.excludes(sampleYokohamaRoute(layout,layout.internationalBridge.stations.midspan)));
});

test('every signal footing stays off mapped roads, including the outside of the Customs bend',()=>{
  for(const p of plan.signals){
    assert.equal(p.aspect,'green');
    assert.ok(mapData.route.nodeIds.includes(p.id));
    for(const seg of layout.segments){
      if(seg.id==='waterfront')continue;
      for(let i=1;i<seg.samples.length;i++){
        const a=seg.samples[i-1],b=seg.samples[i],dx=b.x-a.x,dz=b.z-a.z;
        const t=Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)));
        assert.ok(Math.hypot(p.x-a.x-dx*t,p.z-a.z-dz*t)>seg.width/2+.45,p.en+' on '+seg.id);
      }
    }
  }
});

test('bridge paint follows the asphalt grade and low quality keeps all names and signals',t=>{
  const names=[];
  const original=Object.getOwnPropertyDescriptor(globalThis,'document');
  globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(str){names.push(str);}})})};
  t.after(()=>{if(original)Object.defineProperty(globalThis,'document',original);else delete globalThis.document;});
  const city=new THREE.Group(),scene=createIntersections({city,layout,mapData});
  const [metal,faces,glow]=city.children;
  const state=Object.freeze(sampleYokohamaRoute(layout,layout.internationalBridge.stations.approach));
  scene.update(state,.2);
  assert.ok(scene.diagnostics().visibleGlints>0);
  assert.ok(plan.signals.every(({ja,en})=>names.includes(ja)&&names.includes(en)));
  assert.equal(city.children.length,3);
  assert.ok(glow.userData.collisionHeightIgnore&&faces.userData.collisionHeightIgnore);
  const bridge=layout.internationalBridge;
  const roads=mapData.roads.filter(r=>r.id===220878903).map(bridge.gradeRoad);
  const ribbon=new THREE.Mesh(ribbonGeometry(roads,{height:.025}),new THREE.MeshBasicMaterial());
  const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  let checks=0;
  for(const p of plan.crossings.filter(p=>p.id===3395063343||p.id===3395058669)){
    for(const d of [-1.5,0,1.5]){
      // Six stripes on this 6.8 m carriageway. The lane centre is a gap.
      const {x,z}=p.local(-.465,d);
      ray.ray.origin.set(x,6,z);
      const paint=ray.intersectObject(metal)[0],surface=ray.intersectObject(ribbon)[0];
      assert.ok(paint&&surface);
      const gap=paint.point.y-surface.point.y;
      assert.ok(gap>.002&&gap<.045,'paint height over wet asphalt '+gap);
      checks++;
    }
  }
  assert.equal(checks,6);
  scene.setQuality(true);
  scene.update(state,.2);
  assert.equal(glow.visible,false);
  assert.equal(scene.diagnostics().drawCalls,2);
  assert.ok(metal.geometry.drawRange.count<metal.geometry.index.count&&faces.visible);
  scene.setQuality(false);scene.update(state,.2);
  assert.equal(metal.geometry.drawRange.count,metal.geometry.index.count);
  assert.ok(glow.visible);
  for(const mesh of [...city.children,ribbon]){mesh.geometry.dispose();mesh.material.dispose();}
});
