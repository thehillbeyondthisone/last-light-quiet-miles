import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createEchoCity} from '../src/z31/echoCity.js';
import {echoArrival} from '../src/z31/echoPulse.js';
import {createVibeSettings} from '../src/z31/vibeSettings.js';
import {echoOptions} from '../src/z31/echoTimeline.js';

test('a pulse reaches near pavement, higher walls and distant sky in spatial order',()=>{
  const event={x:40,y:12.7,z:-80};
  const near=echoArrival(event,{x:40,y:12,z:-90});
  const wall=echoArrival(event,{x:50,y:50,z:-140});
  const sky=echoArrival(event,{x:50,y:180,z:-300});
  assert.ok(near<wall&&wall<sky);
  assert.equal(echoArrival(event,{x:40,y:12.7,z:-152}),1);
});

test('the recorded wave stays in the route after driving, pitching and turning',()=>{
  const frame=new THREE.Group(),city=new THREE.Group();frame.add(city);
  const settings=createVibeSettings({persist:false}),echo=createEchoCity({road:{frame,city},settings});
  echo.setEnabled(true);echo.trigger({x:40,z:-80,roadHeight:12,speed:60});
  frame.position.set(-160,-12,220);frame.rotation.set(.08,1.1,0);
  echo.update({x:160,z:-220,roadHeight:12},.1);
  assert.deepEqual(echo.pulse.packets[0].value.toArray().slice(0,2),[40,-80]);
  assert.deepEqual(echo.pulse.uniforms.route.value.elements,frame.matrixWorld.clone().invert().elements);
  echo.beginReflection();assert.equal(echo.pulse.uniforms.delay.value,-settings.values.echoLead);
  echo.endReflection();assert.equal(echo.pulse.uniforms.delay.value,0);
  echo.dispose();
});

test('DMT persists independently of Echo and does not change material graph on toggles',()=>{
  const settings=createVibeSettings({persist:false}),city=new THREE.Group();
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());city.add(mesh);
  const echo=createEchoCity({road:{city},settings}),node=mesh.material.emissiveNode;
  assert.equal(settings.values.dmtMode,false);
  settings.set('dmtMode',true);echo.update({},.1);assert.ok(echo.vision.value>0);
  echo.setEnabled(false);echo.update({},.1);assert.ok(echo.vision.value>0);
  assert.equal(echo.pulse.uniforms.gain.value,0);
  settings.set('dmtIntensity',0);const previous=echo.vision.value;echo.update({},.1);assert.ok(echo.vision.value<previous);
  assert.equal(mesh.material.emissiveNode,node);
  echo.dispose();mesh.geometry.dispose();mesh.material.dispose();
});

test('the original city anchor does not move an emitted pulse away from the car',()=>{
  const frame=new THREE.Group();frame.position.set(-138,5.4,34);frame.rotation.y=1.349;
  const echo=createEchoCity({road:{frame,isUpstreamCity:true}}),state={x:7,z:-42,heading:.8};
  echo.setEnabled(true);echo.trigger(state);echo.update(state,.1);
  const carOrigin=new THREE.Vector3(0,.7,0).applyMatrix4(echo.pulse.uniforms.route.value);
  assert.ok(carOrigin.distanceTo(new THREE.Vector3(7,.7,-42))<1e-8);
  echo.dispose();
});

test('older saved local-wave tuning upgrades once and the DMT preference survives reload',()=>{
  const previous=globalThis.localStorage;let saved=JSON.stringify({echoSpeed:9,echoRadius:38});
  globalThis.localStorage={getItem:()=>saved,setItem:(key,value)=>{saved=value;}};
  try{
    const settings=createVibeSettings();assert.equal(settings.values.echoSpeed,72);assert.equal(settings.values.echoRadius,912);
    settings.set('dmtMode',true);settings.set('dmtIntensity',.9);
    const reload=createVibeSettings();assert.equal(reload.values.echoSpeed,72);assert.equal(reload.values.echoRadius,912);
    assert.equal(reload.values.dmtMode,true);assert.equal(reload.values.dmtIntensity,.9);
  }finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});

test('music pulse controls clamp safely, persist and reset with Echo presets',()=>{
  const previous=globalThis.localStorage;let saved=JSON.stringify({echoModel:'radial-v2',echoAuto:false,echoSensitivity:.8});
  globalThis.localStorage={getItem:()=>saved,setItem:(key,value)=>{saved=value;}};
  try{
    const settings=createVibeSettings();
    assert.equal(settings.values.echoAuto,false);assert.equal(settings.values.echoSensitivity,.8);
    assert.equal(settings.values.echoPulseIntensity,1);assert.equal(settings.values.echoThreshold,.05);
    settings.set('echoPulseIntensity',.4);settings.set('echoThreshold',.65);
    assert.equal(settings.values.echoPreset,'custom');
    const reload=createVibeSettings();
    assert.equal(reload.values.echoAuto,false);assert.equal(reload.values.echoPulseIntensity,.4);assert.equal(reload.values.echoThreshold,.65);
    reload.set('echoPulseIntensity',100);reload.set('echoThreshold',-1);
    assert.equal(reload.values.echoPulseIntensity,2);assert.equal(reload.values.echoThreshold,0);
    reload.reset();assert.equal(reload.values.echoPulseIntensity,1);assert.equal(reload.values.echoThreshold,.05);
    const invalid=echoOptions({echoPulseIntensity:NaN,echoThreshold:Infinity});
    assert.equal(invalid.pulseIntensity,1);assert.equal(invalid.threshold,.05);
  }finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
