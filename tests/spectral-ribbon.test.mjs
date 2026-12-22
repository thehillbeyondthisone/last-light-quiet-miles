import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createRibbonSignal} from '../src/z31/ribbonSignal.js';
import {createSpectralRibbon,collectSpectralRibbonAnchors} from '../src/z31/spectralRibbon.js';
import {createDmtJourney} from '../src/z31/dmtJourney.js';

const sine=phase=>Float32Array.from({length:2048},(_,i)=>Math.sin(i*Math.PI/64+phase)*.2);
test('waveform history triggers notes, retains older spectra and clears to exact silence',()=>{
  const signal=createRibbonSignal({width:128,rows:3}),data=signal.data;
  signal.push(sine(0),new Float32Array([.2,.8]));
  const first=data.slice(0,128*4);
  signal.push(sine(1.1),new Float32Array([.9,.1]));
  const second=data.slice(128*4,256*4);
  let deviation=0;for(let i=0;i<first.length;i+=4)deviation+=Math.abs(first[i]-second[i]);
  assert.ok(deviation/128<8,'zero crossings keep the same note spatially stable');
  assert.equal(data[1],51);assert.ok(Math.abs(data[128*4+1]-230)<=1);
  signal.push(sine(0),[]);signal.push(sine(0),[]);
  assert.equal(signal.head,0);assert.equal(signal.data,data,'uploads reuse one array');
  signal.clear();assert.equal(signal.frames,0);assert.equal(signal.rms,0);
  for(let i=0;i<data.length;i+=4){assert.equal(data[i],128);assert.equal(data[i+1],0);}
});

test('road anchors retain elevation, skip covered road and transform baked map coordinates',()=>{
  const anchors=collectSpectralRibbonAnchors({layout:{segments:[{width:12,samples:[
    {x:0,y:12,z:-20,distance:20,covered:true},
    {x:0,y:12,z:-40,distance:40,heading:.4},
    {x:0,y:12,z:-90,distance:90,heading:.4},
  ]}]}});
  assert.equal(anchors.length,2);assert.ok(anchors.every(a=>a.y===12&&a.heading===.4));
  const frame=new THREE.Group();frame.position.set(3,0,5);
  const grid=new Uint8Array(20*20).fill(4);
  const baked=collectSpectralRibbonAnchors({frame,driveMap:{grid,cell:1,resolution:20,size:20,center:new THREE.Vector3(),roadY:0}},{spacing:10});
  assert.equal(baked[0].x,-3);assert.equal(baked[0].z,-9.5);
});

function harness(profile={}){
  const frame=new THREE.Group(),settings={values:{spectralRibbon:true,intensity:1.5,reactive:true}};
  const road={frame,layout:{segments:[{width:12,samples:[{x:0,y:0,z:-22,distance:22},{x:0,y:0,z:-64,distance:64}]}]}};
  const journey=createDmtJourney({settings});let reads=0;
  const ribbon=createSpectralRibbon({road,settings,visionJourney:journey,profile,getWaveform:out=>{reads++;out.set(sine(0));}});
  const state={ignition:true,tape:true,volume:.5};
  const levels={gate:1,energy:.6,bass:.7,mid:.5,high:.3,spectrum:new Float32Array(16).fill(.5)};
  const settle=()=>{for(let i=0;i<120;i++)ribbon.update(state,1/60,levels);};
  return {frame,settings,journey,ribbon,state,levels,settle,reads:()=>reads};
}

test('transport and silence gate real audio sampling; a paused frame preserves history and shape',()=>{
  const h=harness();h.settle();
  assert.equal(h.ribbon.root.visible,true);assert.ok(h.reads()>=58&&h.reads()<=62);
  assert.ok(h.ribbon.signal.rms>.1);
  const history=h.ribbon.signal.data.slice(),clock=h.ribbon.diagnostics().clock,reads=h.reads();
  h.ribbon.update(h.state,.1,h.levels,true);
  assert.equal(h.ribbon.diagnostics().clock,clock);assert.equal(h.reads(),reads);assert.deepEqual(h.ribbon.signal.data,history);
  for(const state of [{muted:true},{volume:0},{ignition:false},{source:'tape',tape:false}]){
    h.ribbon.update({...h.state,...state},.1,h.levels);
    assert.equal(h.ribbon.diagnostics().musicActive,false);assert.equal(h.ribbon.signal.frames,0);
  }
  h.ribbon.dispose();
});

test('vision adds silent geometry on the shared clock; off and zero restore exact off',()=>{
  const h=harness();h.state.tape=false;h.settle();assert.equal(h.ribbon.root.visible,false);
  h.journey.uniforms.amount.value=.8;h.settle();assert.equal(h.ribbon.root.visible,true);
  assert.equal(h.reads(),0);assert.equal(h.ribbon.uniforms.visionClock,h.journey.uniforms.clock);
  h.settings.values.spectralRibbon=false;h.ribbon.update(h.state,0,h.levels);assert.equal(h.ribbon.root.visible,false);
  h.settings.values.spectralRibbon=true;h.settings.values.spectralRibbonIntensity=0;
  h.ribbon.update(h.state,0,h.levels);assert.equal(h.ribbon.root.visible,false);
  h.ribbon.dispose();
});

test('world-space placement, one bounded draw, lower quality and disposal remain independent of the camera',()=>{
  const h=harness();h.settle();const normal=h.ribbon.diagnostics();
  const anchors=structuredClone(h.ribbon.anchors);h.frame.position.set(2,-12,20);h.frame.rotation.y=.2;
  h.settle();assert.deepEqual(h.ribbon.anchors,anchors);assert.equal(h.ribbon.root.parent,h.frame);
  h.ribbon.setQuality(true);h.ribbon.update(h.state,.1,h.levels);const low=h.ribbon.diagnostics();
  assert.ok(low.instances<normal.instances);assert.ok(low.triangles<normal.triangles);assert.equal(low.draws,1);
  assert.equal(low.extraRenderTargets,0);assert.equal(low.extraPostPasses,0);
  assert.equal(h.ribbon.root.userData.collisionHeightIgnore,true);
  let disposed=0;h.ribbon.signalTexture.addEventListener('dispose',()=>disposed++);
  h.ribbon.dispose();h.ribbon.dispose();assert.equal(disposed,1);assert.equal(h.ribbon.root.parent,null);
});
