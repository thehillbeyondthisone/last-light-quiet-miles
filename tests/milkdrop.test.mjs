import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createMilkdrop,MILKDROP_PRESETS} from '../src/z31/milkdrop.js';
import {createVibeSettings,SETTINGS_SCHEMA} from '../src/z31/vibeSettings.js';

const music={gate:1,energy:.35,bass:.5,mid:.25,high:.1};
function harness(options={}){
  const calls={create:0,connect:[],disconnect:[],render:[],sizes:[],presets:[],released:0};
  const scene=new THREE.Scene(),car=new THREE.Group(),frame=new THREE.Group();scene.add(car,frame);
  const node={},context={state:'running'},settings={values:{milkdrop:true,intensity:1.5,...options.values}};
  const engine={connectAudio:source=>calls.connect.push(source),disconnectAudio:source=>calls.disconnect.push(source),
    loadPreset:(preset,blend)=>calls.presets.push({preset,blend}),render:frame=>calls.render.push(frame),
    setRendererSize:(...args)=>calls.sizes.push(args),renderer:{gl:{getExtension:()=>({loseContext:()=>calls.released++})}}};
  const runtime={createVisualizer:(...args)=>{calls.create++;calls.options=args[2];return engine;},presets:MILKDROP_PRESETS.map(({key})=>({key}))};
  const visualizer=createMilkdrop({road:{frame},cockpit:{car},settings,getAudioSource:()=>({node,context}),
    canvasFactory:()=>({width:0,height:0,getContext:()=>null}),runtimeLoader:async()=>runtime,...options});
  return {visualizer,settings,calls,scene,node,context,engine};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('directed drive prepares a silent preset and reuses its input without opening the display',async()=>{
  const {visualizer:v,calls,node,context}=harness();
  context.state='suspended';
  await v.prepare({node,context});
  assert.equal(v.diagnostics().active,false);assert.equal(v.diagnostics().frames,0);
  assert.equal(calls.render.length,1);
  context.state='running';v.update({},.05,music);
  assert.equal(v.diagnostics().active,true);assert.equal(calls.create,1);
  assert.deepEqual(calls.connect,[node]);assert.equal(calls.presets.length,1);
  v.dispose();
});

test('the full standard catalog has unique, persisted choices and resolves every runtime preset',async()=>{
  const {default:pack}=await import('butterchurn-presets');
  const names=new Set(Object.keys(pack.getPresets()));
  names.add('Aderrasi - Kevlar Tunnel');names.add('Eo.S. - repeater 15 - kaleidoscope b');
  assert.equal(MILKDROP_PRESETS.length,names.size);assert.ok(names.size>=100);
  assert.equal(new Set(MILKDROP_PRESETS.map(p=>p.key)).size,names.size);
  const item=SETTINGS_SCHEMA.flatMap(s=>s.items).find(item=>item.key==='milkdropPreset');
  assert.deepEqual(item.options.slice(1).map(([key])=>key),MILKDROP_PRESETS.map(p=>p.key));
  const settings=createVibeSettings({persist:false});
  for(const preset of MILKDROP_PRESETS){
    assert.ok(names.has(preset.name));settings.set('milkdropPreset',preset.key);
    assert.equal(settings.values.milkdropPreset,preset.key);
  }
});

test('MilkDrop waits for real sound and connects only the existing head-unit music tap',async()=>{
  const {visualizer:v,calls,node}=harness();
  v.update({},.1,{gate:1,energy:0});await settle();assert.equal(calls.create,0);
  v.update({},.1,music);assert.equal(v.diagnostics().status,'loading');await settle();
  assert.equal(calls.create,1);assert.deepEqual(calls.connect,[node]);assert.equal(calls.options.pixelRatio,1);
  v.update({},.05,music);assert.equal(v.diagnostics().active,true);assert.equal(v.diagnostics().frames,1);
  assert.equal(calls.presets[0].preset.key,'aurora');assert.equal(calls.presets[0].blend,0);
  assert.equal(v.diagnostics().screens,3);assert.equal(v.diagnostics().extraPasses,0);assert.equal(v.diagnostics().internalFeedback,true);
  v.dispose();assert.deepEqual(calls.disconnect,[node]);assert.equal(calls.released,1);
});

test('preset rendering, quality, and texture upload stay within their frame budget',async()=>{
  const {visualizer:v,calls,settings}=harness();v.update({},.05,music);await settle();v.update({},.05,music);
  let before=v.diagnostics().frames;
  for(let i=0;i<60;i++)v.update({},1/60,music);
  assert.ok(v.diagnostics().frames-before<=24);assert.ok(v.texture.version>1);
  v.setQuality(true);assert.deepEqual(v.diagnostics().resolution,[256,144]);assert.equal(calls.sizes.at(-1)[2].pixelRatio,1);
  before=v.diagnostics().frames;
  for(let i=0;i<60;i++)v.update({},1/60,music);
  assert.ok(v.diagnostics().frames-before<=12);assert.equal(v.diagnostics().updateHz,12);
  settings.values.milkdropPreset='tunnel';v.update({},.1,music);
  assert.equal(v.diagnostics().presetKey,'tunnel');assert.equal(calls.presets.at(-1).preset.key,'tunnel');assert.ok(calls.presets.at(-1).blend>0);
  v.dispose();
});

test('previous and next wrap, persist manual choices, and work before music or runtime loading',async()=>{
  const {visualizer:v,calls,settings}=harness();
  const saved=[];settings.set=(key,value)=>{settings.values[key]=value;saved.push([key,value]);};
  assert.equal(v.previousPreset(),MILKDROP_PRESETS.at(-1).name);
  assert.equal(v.diagnostics().presetKey,MILKDROP_PRESETS.at(-1).key);assert.equal(calls.create,0);
  assert.equal(settings.values.milkdropPreset,MILKDROP_PRESETS.at(-1).key);
  v.update({},.05,music);assert.equal(v.diagnostics().status,'loading');
  v.nextPreset();await settle();
  assert.equal(calls.presets.at(-1).preset.key,'aurora');
  // A settings change while paused is the starting point for the next step.
  settings.values.milkdropPreset='tunnel';v.nextPreset();
  assert.equal(v.diagnostics().presetKey,'kaleidoscope');
  v.nextPreset();assert.equal(v.diagnostics().presetKey,MILKDROP_PRESETS[3].key);
  settings.values.milkdropPreset=MILKDROP_PRESETS.at(-1).key;v.nextPreset();
  assert.equal(v.diagnostics().presetKey,'aurora');
  for(let i=0;i<340;i++)v.update({},.1,music);
  assert.equal(v.diagnostics().presetKey,'aurora','manual selection stays selected');
  assert.deepEqual(saved.at(-1),['milkdropPreset','aurora']);
  settings.values.milkdropPreset='auto';
  for(let i=0;i<340;i++)v.update({},.1,music);
  assert.equal(v.diagnostics().presetKey,'tunnel','Auto resumes timed crossfades');
  v.dispose();
});

test('mute, silence, the master switch, and disabled MilkDrop stop feedback work immediately',async()=>{
  const {visualizer:v,calls,settings}=harness();v.update({},.05,music);await settle();v.update({},.05,music);
  const parkedFrames=calls.render.length;v.update({ignition:false,source:'tape',tape:true},.1,music);
  assert.equal(v.diagnostics().active,true);assert.ok(calls.render.length>parkedFrames,'audible engine-off listening still drives the screen');
  const before=calls.render.length;
  for(const state of [{muted:true},{volume:0},{source:'tape',tape:false}]){
    v.update(state,.1,music);assert.equal(v.uniforms.gate.value,0);assert.ok(v.visuals.every(mesh=>!mesh.visible));
  }
  v.update({},.1,{gate:1});assert.equal(v.diagnostics().active,false);
  settings.values.reactive=false;v.update({},.1,music);assert.equal(calls.render.length,before);
  settings.values.reactive=true;settings.values.milkdrop=false;v.update({},.1,music);assert.equal(v.group.visible,false);
  settings.values.milkdrop=true;settings.values.milkdropIntensity=0;v.update({},.1,music);assert.equal(calls.render.length,before);
  settings.values.milkdropIntensity=1;v.update({source:'radio',tape:false},.1,music);assert.equal(v.diagnostics().active,true);
  v.dispose();
});

test('route screens follow car pose while the cabin panel stays fixed and height-excluded',()=>{
  const {visualizer:v,scene}=harness();scene.updateMatrixWorld(true);const cabinPosition=v.cabin.getWorldPosition(new THREE.Vector3());
  v.update({x:5,z:-20,heading:.4},.05,{});scene.updateMatrixWorld(true);
  const expected=new THREE.Matrix4().makeRotationY(-.4).multiply(new THREE.Matrix4().makeTranslation(-5,0,20));
  v.street.matrix.elements.forEach((value,i)=>assert.ok(Math.abs(value-expected.elements[i])<1e-10));
  assert.deepEqual(v.cabin.getWorldPosition(new THREE.Vector3()).toArray(),cabinPosition.toArray());assert.equal(v.group.userData.collisionHeightIgnore,true);
  assert.equal(v.diagnostics().cabinLayout,'passenger-listening-console');
  assert.ok(v.visuals.every(mesh=>!mesh.material.transparent&&mesh.material.depthWrite),'screens use stable opaque depth ordering');
  assert.ok(v.street.children.every(mesh=>mesh.position.y-.9>2.2));
  v.dispose();assert.equal(v.group.parent,null);
});

test('runtime failures remain reviewable and a pending import cannot resurrect a disposed display',async()=>{
  const {visualizer:v}=harness({runtimeLoader:async()=>{throw new Error('No WebGL2');}});v.update({},.05,music);await settle();
  assert.equal(v.diagnostics().status,'unavailable');assert.equal(v.diagnostics().error,'No WebGL2');assert.equal(v.diagnostics().active,false);v.dispose();
  let resolve,created=0;
  const pending=harness({runtimeLoader:()=>new Promise(done=>{resolve=done;})}).visualizer;
  pending.update({},.05,music);pending.dispose();resolve({createVisualizer:()=>{created++;},presets:[]});await settle();assert.equal(created,0);
});
