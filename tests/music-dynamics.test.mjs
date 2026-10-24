import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {SPECTRUM_BANDS,SPECTRUM_EDGES,readLogSpectrum,createMusicDynamics} from '../src/z31/musicDynamics.js';
import {createMusicReactor} from '../src/z31/musicReactor.js';
import {SETTING_DEFAULTS} from '../src/z31/vibeSettings.js';

const settings={...SETTING_DEFAULTS};
const bytes=new Uint8Array(1024),rate=48000,fftSize=2048;
function source({bass=.7,mid=.45,high=.3,spectrum=bytes}={}){return {live:true,bass,mid,high,spectrum,sampleRate:rate,fftSize};}
const grid=(time,extra={})=>({status:'ready',playing:true,trackId:1,title:'fixture',time,beatIndex:Math.floor(time*2),beatElapsed:time%.5,energy:.8,...extra});
function advance(dynamics,seconds,input){for(let i=0;i<Math.round(seconds*60);i++)dynamics.update(1/60,{...input,settings});return dynamics.levels;}

test('sixteen logarithmic columns preserve frequency locality, ordering and finite silence',()=>{
  assert.equal(SPECTRUM_EDGES.length,17);assert.equal(SPECTRUM_BANDS,16);
  for(let i=1;i<SPECTRUM_EDGES.length;i++)assert.ok(SPECTRUM_EDGES[i]>SPECTRUM_EDGES[i-1]);
  for(const hz of [90,700,5500]){
    const spectrum=new Uint8Array(1024);spectrum[Math.round(hz/(rate/fftSize))]=255;
    const result=readLogSpectrum(spectrum,rate,fftSize);
    const lit=Array.from(result,(v,i)=>v>.01?i:-1).filter(i=>i>=0);
    assert.ok(lit.length>0&&lit.length<=2,`${hz} Hz must light its own range, got ${lit}`);
    const strongest=Array.from(result).indexOf(Math.max(...result));
    assert.ok(hz>=SPECTRUM_EDGES[strongest]-(rate/fftSize)&&hz<=SPECTRUM_EDGES[strongest+1]+rate/fftSize);
  }
  assert.deepEqual(Array.from(readLogSpectrum(null,NaN,0)),Array(16).fill(0));
});

test('window envelopes have fast attack, slower release and falling peak holds',()=>{
  const d=createMusicDynamics(),spectrum=new Uint8Array(1024).fill(220),band=source({spectrum});
  advance(d,.8,{active:true,bands:band});const loud=d.levels.spectrum[8];assert.ok(loud>.5);
  spectrum.fill(0);d.update(1/60,{active:true,bands:source({spectrum,bass:0,mid:0,high:0}),settings});
  assert.ok(d.levels.spectrum[8]>loud*.8);assert.ok(d.levels.peaks[8]>d.levels.spectrum[8]);
  advance(d,2,{active:true,bands:source({spectrum,bass:0,mid:0,high:0})});
  assert.ok(d.levels.spectrum[8]<.001);assert.ok(d.levels.peaks[8]<.01);
});

test('a steady synthesized tone has no invented recurring beats or changing columns',()=>{
  const d=createMusicDynamics(),spectrum=new Uint8Array(1024).fill(170),band=source({spectrum,bass:.65,mid:.4,high:.1});
  advance(d,2,{active:true,bands:band});const beats=d.levels.beats,before=Array.from(d.levels.spectrum);
  advance(d,3,{active:true,bands:band});assert.equal(d.levels.beats,beats);
  assert.ok(before.every((v,i)=>Math.abs(v-d.levels.spectrum[i])<.001));assert.equal(d.levels.spectrumSource,'fft');
});

test('song beat timing fires once and musical energy makes quiet sections quieter',()=>{
  function impact(value){
    const d=createMusicDynamics(),band=source({bass:value,mid:value,high:value});
    for(let i=0;i<90;i++)d.update(1/60,{active:true,bands:band,frame:grid(i/60),settings});
    const before=d.levels.beats;
    d.update(1/60,{active:true,bands:band,frame:grid(1.5),settings});const beat=d.levels.beat;
    for(let i=0;i<4;i++)d.update(1/60,{active:true,bands:band,frame:grid(1.5+(i+1)/60),settings});
    assert.equal(d.levels.beats,before+1);return beat;
  }
  assert.ok(impact(.9)>impact(.2)*3,'chorus and breakdown must not have identical beat flashes');
});

test('an actual rise after a quiet section gives one drop envelope, sustained volume settles',()=>{
  const d=createMusicDynamics();advance(d,2,{active:true,bands:source({bass:.12,mid:.12,high:.12})});
  advance(d,.25,{active:true,bands:source({bass:.95,mid:.95,high:.95})});assert.ok(d.levels.drop>.3);
  advance(d,6,{active:true,bands:source({bass:.95,mid:.95,high:.95})});assert.ok(d.levels.drop<.005);
});

test('pause, mute or reactive off settle exactly with zero spectrum and no continued beats',()=>{
  for(const disabled of [{active:false},{active:true,settings:{...settings,reactive:false}}]){
    const d=createMusicDynamics(),band=source({spectrum:new Uint8Array(1024).fill(240)});
    advance(d,1,{active:true,bands:band,frame:grid(.5)});const beats=d.levels.beats;
    for(let i=0;i<120;i++)d.update(1/60,{bands:band,frame:grid(i/60),settings,...disabled});
    assert.equal(d.levels.gate,0);assert.equal(d.levels.beat,0);assert.equal(d.levels.hue,0);
    assert.equal(d.levels.beats,beats);assert.deepEqual(Array.from(d.levels.spectrum),Array(16).fill(0));
  }
});

test('seek, loop and source change clear peaks and suppress stale musical cues',()=>{
  for(const next of [grid(20),grid(0),grid(.5,{trackId:2,title:'other'})]){
    const d=createMusicDynamics(),band=source({spectrum:new Uint8Array(1024).fill(230)});
    advance(d,1,{active:true,bands:band,frame:grid(3)});const beats=d.levels.beats;
    d.update(1/60,{active:true,bands:source({bass:0,mid:0,high:0,spectrum:new Uint8Array(1024)}),frame:next,settings});
    assert.equal(d.levels.beats,beats);assert.equal(d.levels.beat,0);assert.equal(d.levels.drop,0);
    assert.deepEqual(Array.from(d.levels.spectrum),Array(16).fill(0));
  }
});

test('invalid audio values and zero-delta frames cannot poison reusable envelopes',()=>{
  const d=createMusicDynamics(),arrays=[d.levels.spectrum,d.levels.peaks];
  for(const dt of [NaN,Infinity,-1,0,.1])d.update(dt,{active:true,bands:source({bass:NaN,mid:Infinity,high:-1}),settings});
  for(const value of Object.values(d.levels)){if(typeof value==='number')assert.ok(Number.isFinite(value));}
  assert.ok(d.levels.spectrum.every(Number.isFinite));assert.equal(d.levels.spectrum,arrays[0]);assert.equal(d.levels.peaks,arrays[1]);
});

test('explicit source keys distinguish radio and synth with identical cassette metadata',()=>{
  const d=createMusicDynamics(),band=source({spectrum:new Uint8Array(1024).fill(230)});
  const frame={status:'unavailable',playing:false,title:'Night Demo (synth)',trackId:1,time:0};
  for(let i=0;i<90;i++)d.update(1/60,{active:true,bands:band,frame,sourceKey:'tape:1',settings});
  assert.ok(d.levels.peaks[7]>.5);const count=d.levels.beats;
  // Deliberately supply the stale old FFT here, just as the audio graph can do
  // during the transport action's first render frame.
  for(const sourceKey of ['radio:FM:94.7','radio:FM:98.1','tape:1']){
    d.update(1/60,{active:true,bands:band,frame,sourceKey,settings});
    assert.equal(d.levels.beats,count);assert.equal(d.levels.beat,0);assert.equal(d.levels.drop,0);
    assert.deepEqual(Array.from(d.levels.peaks),Array(16).fill(0));
  }
});

test('material reactor wires hue and wave speed; off restores the authored post/fog/exposure',()=>{
  const scene=new THREE.Scene();scene.fog=new THREE.Fog(0x161323,30,145);const baseFog=scene.fog.color.clone();
  const pipeline={bloomPass:{strength:{value:0},radius:{value:0}},look:{uniforms:{vignetteIntensity:{value:0}}}},renderer={toneMappingExposure:0};
  const values={...settings,waveSpeed:93,colourDrift:.5},r=createMusicReactor({settings:{values},scene,pipeline,renderer});
  for(let i=0;i<100;i++)r.update(1/60,{active:true,bands:source(),frame:grid(i/60)});
  assert.equal(r.uniforms.waveSpeed.value,93);assert.ok(r.uniforms.hue.value>0);assert.equal(r.levels.spectrum.length,16);
  r.apply();assert.ok(pipeline.bloomPass.strength.value>values.bloomStrength);
  values.intensity=0;r.update(1/60,{active:true,bands:source(),frame:grid(1.7)});r.apply();
  assert.equal(r.uniforms.hue.value,0);assert.equal(pipeline.bloomPass.strength.value,values.bloomStrength);
  assert.equal(renderer.toneMappingExposure,values.exposure);assert.deepEqual(scene.fog.color,baseFog);
  values.intensity=settings.intensity;
  for(let i=0;i<120;i++)r.update(1/60,{active:false,bands:source(),frame:grid(2+i/60)});
  r.apply();assert.equal(pipeline.bloomPass.strength.value,values.bloomStrength);assert.equal(renderer.toneMappingExposure,values.exposure);assert.deepEqual(scene.fog.color,baseFog);
});
