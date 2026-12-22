import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createJourneyLayout} from '../src/z31/journeyLayout.js';
import {createDmtJourney} from '../src/z31/dmtJourney.js';
import {createVisionArchitecture,createVisionFieldGeometry,collectVisionVaultAnchors} from '../src/z31/visionArchitecture.js';
import {tempoMotionGain,sampleVisionPassage} from '../src/z31/visionPace.js';

test('fractal sheets rise from a source plane and surrounding folds join ground to sky',()=>{
  for(const side of [false,true]){
    const geometry=createVisionFieldGeometry({side,columns:32,rows:24});
    assert.ok(geometry.boundingBox.max.z-geometry.boundingBox.min.z>.16);
    assert.ok([...geometry.attributes.position.array,...geometry.attributes.normal.array].every(Number.isFinite));
    for(const index of geometry.index?.array??[])assert.ok(index<geometry.attributes.position.count);
    assert.equal(geometry.boundingBox.min.y,0);
    if(!side){
      for(let i=0;i<=32;i++){
        assert.equal(geometry.attributes.position.getY(i),0);
        assert.ok(Math.abs(geometry.attributes.position.getY(24*33+i))<1e-8);
      }
    }else assert.equal(geometry.boundingBox.max.y,1);
    geometry.dispose();
  }
});

test('vaults follow the elevated route and leave covered segments and junction mouths clear',()=>{
  const layout=createJourneyLayout(),anchors=collectVisionVaultAnchors({layout});
  assert.ok(anchors.length>50);assert.ok(anchors.some(a=>a.y>8));
  for(const a of anchors){
    const segment=layout.segments.find(s=>s.id===a.segmentId);
    const point=segment.samples.find(p=>p.distance===a.distance);
    assert.equal(point.covered,false);assert.ok(a.distance>=30&&a.distance<=segment.length-30);
    assert.equal(a.y,point.y);assert.equal(a.heading,point.heading);
  }
});

test('phasing geometry follows DMT, respects quality and returns to exact off',()=>{
  const layout=createJourneyLayout(),frame=new THREE.Group(),settings={values:{dmtMode:true,dmtEvolution:'hold',dmtIntensity:1,unfoldingIntensity:1}};
  const journey=createDmtJourney({settings}),effect=createVisionArchitecture({road:{frame,layout},settings,journey});
  const p=layout.segments.find(s=>s.id==='highway').samples.find(p=>p.distance>850);
  const transform=new THREE.Matrix4().makeRotationY(-p.heading).multiply(new THREE.Matrix4().makeTranslation(-p.x,-p.y,-p.z));
  transform.decompose(frame.position,frame.quaternion,frame.scale);frame.updateMatrixWorld(true);
  const state={x:p.x,z:p.z,ignition:true},before={...state};
  for(let i=0;i<120;i++){journey.update(.05);effect.update(state,.05,{gate:1,bpm:170,energy:1});}
  const full=effect.diagnostics();assert.ok(full.roadSheets>=4);assert.equal(full.skySheets,full.roadSheets);
  assert.equal(full.surroundingSheets,full.roadSheets*2);assert.ok(full.behindCar>0);assert.ok(full.pace>1.8);
  assert.equal(full.wireframes,false);assert.equal(full.driveThroughDissolve,true);
  assert.equal(full.faces,0);assert.equal(full.vaults,0);assert.equal(full.phasing,true);
  assert.deepEqual(state,before);assert.equal(full.extraPasses,0);assert.equal(full.extraRenderTargets,0);
  assert.ok(effect.meshes.every(m=>m.userData.collisionHeightIgnore&&!m.material.depthWrite&&m.material.transparent));
  assert.ok(effect.materials.every(m=>m.forceSinglePass),'thin membranes do not need back/front draw pairs');
  assert.ok(full.triangles<=4*4*36*24*2,'balanced tunnel stays within the reduced geometry budget');
  assert.ok(full.opacity<=.35);assert.equal(full.featheredBorders,true);
  const fullTriangles=effect.meshes[0].geometry.index.count;
  effect.setQuality(true);effect.update(state,.2);assert.ok(effect.diagnostics().fractals<full.fractals);
  assert.equal(effect.diagnostics().membranes,0);assert.ok(effect.meshes[0].geometry.index.count<fullTriangles);
  const sharedAmount=journey.uniforms.amount.value;
  settings.values.dmtSpatial=false;
  for(let i=0;i<200;i++)effect.update(state,.05);
  assert.equal(effect.diagnostics().amount,0);assert.ok(effect.meshes.every(m=>m.count===0));
  assert.equal(journey.uniforms.amount.value,sharedAmount,'architecture switch does not advance or stop the shared journey');
  settings.values.dmtSpatial=true;
  const parked={...state,ignition:false,parked:true};
  for(let i=0;i<120;i++)effect.update(parked,.05,{gate:1,energy:1,bpm:170});
  assert.ok(effect.diagnostics().draws>0&&effect.diagnostics().pace>1);
  journey.clear();effect.update(parked,1/60);
  assert.equal(effect.diagnostics().amount,0);
  assert.equal(effect.diagnostics().draws,0);
  effect.dispose();assert.equal(effect.root.parent,null);
});

test('hidden vision shaders prepare once without changing counts, clock or render attachments',async()=>{
  const journey=createDmtJourney(),effect=createVisionArchitecture({road:{frame:new THREE.Group()},settings:{values:{}},journey});
  effect.root.visible=false;
  const initialTarget={},reflection={},initialMRT={},scene={},camera={};
  let target=initialTarget,mrt=initialMRT,calls=0;
  const renderer={xr:{enabled:true},getRenderTarget:()=>target,setRenderTarget:value=>target=value,
    getMRT:()=>mrt,setMRT:value=>mrt=value,async compileAsync(root,view,world){
      calls++;assert.equal(root,effect.root);assert.equal(root.visible,true);assert.equal(view,camera);assert.equal(world,scene);
      assert.ok(effect.meshes.every(mesh=>mesh.count===0));assert.equal(renderer.xr.enabled,false);assert.equal(mrt,null);
    }};
  let beautyCalls=0;
  const request=effect.prepare({renderer,scene,camera,targets:[null,reflection,reflection],prepareBeauty:async root=>{
    beautyCalls++;assert.equal(root,effect.root);assert.equal(root.visible,true);
  }});
  assert.equal(effect.prepare({renderer,scene,camera}),request);
  await request;
  assert.equal(calls,2);assert.equal(beautyCalls,1);assert.equal(effect.root.visible,false);assert.equal(target,initialTarget);assert.equal(mrt,initialMRT);
  assert.equal(renderer.xr.enabled,true);assert.equal(journey.uniforms.clock.value,0);
  assert.equal(effect.diagnostics().warmup,'ready');effect.dispose();
});

test('shader preparation restores renderer state on failure',async()=>{
  const effect=createVisionArchitecture({road:{frame:new THREE.Group()},settings:{values:{}},journey:createDmtJourney()});
  const savedTarget={},savedMRT={};let target=savedTarget,mrt=savedMRT;effect.root.visible=false;
  const renderer={xr:{enabled:true},getRenderTarget:()=>target,setRenderTarget:value=>target=value,getMRT:()=>mrt,setMRT:value=>mrt=value,
    async compileAsync(){throw new Error('compile failed');}};
  await assert.rejects(effect.prepare({renderer,scene:{},camera:{}}),/compile failed/);
  assert.equal(target,savedTarget);assert.equal(mrt,savedMRT);assert.equal(renderer.xr.enabled,true);assert.equal(effect.root.visible,false);
  assert.equal(effect.diagnostics().warmup,'failed');effect.dispose();
});

test('sky passages form continuous normalized blends and fast songs increase visual pace',()=>{
  for(let t=0;t<=180;t+=.1){const w=sampleVisionPassage(t);assert.ok(w.every(v=>v>=0&&v<=1));assert.ok(Math.abs(w.reduce((a,b)=>a+b)-1)<1e-8);}
  assert.deepEqual(sampleVisionPassage(0),[1,0,0]);assert.deepEqual(sampleVisionPassage(30),[0,1,0]);assert.deepEqual(sampleVisionPassage(60),[0,0,1]);
  assert.equal(tempoMotionGain({gate:0,bpm:170,energy:1}),1);
  assert.ok(tempoMotionGain({gate:1,bpm:170,energy:1})>tempoMotionGain({gate:1,bpm:80,energy:.2}));
});
