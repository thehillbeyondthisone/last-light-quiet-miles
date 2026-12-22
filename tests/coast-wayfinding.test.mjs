import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createJourneyLayout,createJourneyMap} from '../src/z31/journeyLayout.js';
import {createCoastWayfindingPlan} from '../src/z31/coastWayfindingPlan.js';

test('Coast furniture leaves the road and listening bay physically clear',()=>{
  const layout=createJourneyLayout(),map=createJourneyMap(layout),plan=createCoastWayfindingPlan(layout);
  assert.ok(map.footprintFree(plan.parking.x,plan.parking.z,plan.parking.heading),'east-facing car fits between the existing bay lines and props');
  for(const anchor of plan.anchors){
    if(anchor.overlay){assert.ok(anchor.panelHeight-anchor.height/2>2.2,'gantry face clears the car');continue;}
    for(const offset of [-anchor.width/2,0,anchor.width/2]){
      const x=anchor.x+Math.cos(anchor.heading)*offset,z=anchor.z-Math.sin(anchor.heading)*offset;
      assert.equal(map.isDrivable(x,z,{y:anchor.y}),false,`${anchor.id} stays outside all driveable corridors, including the apron`);
    }
  }
  const advance=plan.anchors.find(a=>a.id==='bay-advance'),entrance=plan.anchors.find(a=>a.id==='bay-entrance');
  assert.ok(entrance.distance-advance.distance>=90,'rest-area advance sign gives several seconds of notice');
  assert.ok(plan.edgeChunks.length>0);
  for(const chunk of plan.edgeChunks)for(const p of chunk.points)for(const side of [-1,1]){
    const offset=(chunk.width/2+.26)*side;
    assert.equal(map.isDrivable(p.x+Math.cos(p.heading)*offset,p.z-Math.sin(p.heading)*offset,{y:p.y}),false,'homeward kerbs stay outside the road corridor');
    assert.ok(p.distance<=layout.segments.find(s=>s.id==='return').length-45,'the seam mouth stays open');
  }
});

test('The shipped Blender library matches the current route and stays within a small scenery budget',async()=>{
  const metadata=JSON.parse(await fs.readFile(new URL('../public/journey/coast-wayfinding-metadata.json',import.meta.url),'utf8'));
  const plan=createCoastWayfindingPlan();
  assert.deepEqual(metadata.anchors,JSON.parse(JSON.stringify(plan.anchors)),'re-export the live Blender library after changing route staging');
  assert.deepEqual(metadata.parking,plan.parking);
  assert.deepEqual(metadata.edgeChunks,JSON.parse(JSON.stringify(plan.edgeChunks)));
  assert.ok(metadata.summary.triangles<10_000);
  const asset=await fs.readFile(new URL('../public/journey/coast-wayfinding.glb',import.meta.url));
  assert.equal(asset.subarray(0,4).toString(),'glTF');
  assert.ok(asset.length<150_000);
  assert.equal(asset.length,metadata.summary.bytes);
});
