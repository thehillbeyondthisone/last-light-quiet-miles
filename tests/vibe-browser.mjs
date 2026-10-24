import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],failedRequests=[],checks=[];
page.setDefaultTimeout(30000);
page.on('pageerror',error=>errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)failedRequests.push({url:response.url(),status:response.status()});});
await page.addInitScript(()=>{
  const NativeAudio=window.Audio;window.__vibeTestMedia=[];
  window.Audio=function(...args){const media=new NativeAudio(...args);window.__vibeTestMedia.push(media);return media;};
});
const diagnostics=()=>page.evaluate(()=>window.__nightDrive.diagnostics());
const state=()=>page.evaluate(()=>({...window.__nightDrive.state}));
const act=id=>page.evaluate(id=>window.__nightDrive.activate(id),id);
const ready=()=>page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
const beatInput=()=>page.locator('#vibe-beats'),tempoInput=()=>page.locator('#vibe-tempo');
function check(name,condition=true){assert.ok(condition,name);checks.push(name);console.log(name);}
function pulseWav(){
  const sampleRate=11025,seconds=12,samples=new Float32Array(sampleRate*seconds);let seed=31;
  for(let beat=.2;beat<seconds;beat+=.5){
    const start=Math.round(beat*sampleRate);
    for(let i=0;i<Math.round(.07*sampleRate)&&start+i<samples.length;i++){
      seed=(seed*1664525+1013904223)>>>0;
      samples[start+i]+=.8*Math.exp(-i/sampleRate*55)*(Math.sin(i/sampleRate*80*Math.PI*2)*.7+(seed/4294967296*2-1)*.3);
    }
  }
  const bytes=Buffer.alloc(44+samples.length*2);bytes.write('RIFF',0);bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(sampleRate,24);bytes.writeUInt32LE(sampleRate*2,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(samples.length*2,40);
  for(let i=0;i<samples.length;i++)bytes.writeInt16LE(Math.round(samples[i]*32767),44+i*2);
  return {name:'vibe-known-120bpm.wav',mimeType:'audio/wav',buffer:bytes};
}
const fixture=pulseWav();
async function xrPress(id){
  await page.evaluate(id=>{
    const a=window.__nightDrive,d=window.__xrDevice,target=a.targets.find(target=>target.userData.action===id);
    if(!target)throw new Error('Missing physical control '+id);
    const point=target.getWorldPosition(a.seat.clone()),q=target.getWorldQuaternion(target.quaternion.clone()),normal=a.seat.clone().set(0,0,1).applyQuaternion(q);
    a.rig.worldToLocal(point);const inverse=a.rig.quaternion.clone().invert();normal.applyQuaternion(inverse);q.premultiply(inverse);
    d.controllers.right.position.set(d.position.x+point.x+normal.x*.18,d.position.y+point.y+normal.y*.18,d.position.z+point.z+normal.z*.18);
    d.controllers.right.quaternion.copy(q);
  },id);
  await page.waitForTimeout(150);
  await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',1));
  await page.waitForTimeout(120);
  await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',0));
  await page.waitForTimeout(120);
}
let actualSong,knownSong,neonSamples,desktopResult,xrResult;
try{
  await fs.mkdir('evidence',{recursive:true});
  await page.goto(url);await ready();
  const initial=await diagnostics();
  const baseBloom=await page.evaluate(()=>window.__nightDrive.pipeline.bloomPass.strength.value);
  assert.equal(initial.vibe.beatVisuals,true);assert.equal(initial.vibe.tempoCruise,false);assert.equal(initial.cabinNeon.enabled,true);assert.equal(initial.traffic.enabled,false);
  assert.match(initial.audio.title,/NSANE.*REDUX/i);assert.equal(initial.audio.mediaPaused,true);assert.equal(initial.audio.context,'not started');
  check('beat visuals (reactive lights) default on, tempo cruise off, cabin neon on, traffic off, and the actual NSANE REDUX tape is loaded');

  await page.evaluate(()=>window.__nightDrive.audio.prepareVibe());
  actualSong=await page.evaluate(()=>{const a=window.__nightDrive;return{frame:{...a.audio.vibeFrame(a.state)},audio:a.audio.diagnostics()};});
  assert.equal(actualSong.frame.status,'ready');assert.ok(actualSong.frame.bpm>0);assert.ok(actualSong.frame.confidence>=.25,'the actual song must meet the tempo cruise confidence threshold');assert.ok(actualSong.frame.duration>20);assert.ok(actualSong.audio.vibe.beatCount>20);
  assert.equal(actualSong.frame.playing,false);assert.equal(actualSong.frame.time,0);assert.equal(actualSong.audio.mediaPaused,true);assert.equal(actualSong.audio.context,'not started');
  console.log(JSON.stringify({actualSong:actualSong.frame}));
  check('the actual local MP3 decodes and analyzes to a tempo and beat grid without starting audio or the car');

  await beatInput().check();await page.waitForFunction(()=>window.__nightDrive.state.beatVisuals);
  await tempoInput().check();await page.waitForFunction(()=>window.__nightDrive.state.tempoCruise);
  const armed=await state();assert.equal(armed.ignition,false);assert.equal(armed.gear,'P');assert.equal(armed.speed,0);assert.equal(armed.cruise,false);
  await tempoInput().uncheck();assert.equal((await state()).beatVisuals,true);
  check('desktop Beat visuals and Tempo cruise toggles are independent; arming while parked cannot start or shift the car');

  await page.locator('[data-action="ignition"]').click();await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.vibe.playing);
  const cameraBefore=await page.evaluate(()=>({position:window.__nightDrive.camera.position.toArray(),quaternion:window.__nightDrive.camera.quaternion.toArray()}));
  await beatInput().uncheck();await page.waitForFunction(()=>!window.__nightDrive.state.beatVisuals);
  await page.waitForFunction(base=>window.__nightDrive.pipeline.bloomPass.strength.value===base,baseBloom);
  await beatInput().check();
  await page.waitForFunction(base=>window.__nightDrive.pipeline.bloomPass.strength.value>base+.02,baseBloom);
  check('beat visuals modulate the existing bloom using the loaded song clock');
  await beatInput().uncheck();await page.waitForFunction(base=>window.__nightDrive.pipeline.bloomPass.strength.value===base,baseBloom);
  const cameraAfter=await page.evaluate(()=>({position:window.__nightDrive.camera.position.toArray(),quaternion:window.__nightDrive.camera.quaternion.toArray()}));
  assert.deepEqual(cameraAfter,cameraBefore);check('turning Beat visuals off restores the base bloom exactly and leaves the seated view stable');
  await beatInput().check();

  const clockBefore=(await diagnostics()).audio.mediaTime;await page.waitForTimeout(300);
  assert.ok((await diagnostics()).audio.mediaTime>clockBefore);
  await act('tapeFF');await page.waitForFunction(before=>window.__nightDrive.diagnostics().audio.mediaTime>before+14,clockBefore);
  const seek=await page.evaluate(()=>{const a=window.__nightDrive;return {frame:{...a.audio.vibeFrame(a.state)},media:window.__vibeTestMedia[0].currentTime};});
  assert.ok(Math.abs(seek.frame.time-seek.media)<.02);
  await page.locator('[data-action="tape"]').click();await page.waitForFunction(()=>{const audio=window.__nightDrive.diagnostics().audio;return audio.mediaPaused&&!audio.vibe.playing&&audio.vibe.beat===0;});
  const paused=await diagnostics();await page.waitForTimeout(250);const stillPaused=await diagnostics();
  assert.equal(paused.audio.vibe.beat,0);assert.equal(paused.audio.vibe.energy,0);assert.equal(paused.audio.mediaTime,stillPaused.audio.mediaTime);
  check('actual song playback advances, FF follows the media clock, and pause freezes time and removes beat/energy output');
  await page.locator('[data-action="tape"]').click();await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.vibe.playing);
  await page.getByRole('button',{name:'Start night drive'}).click();
  await tempoInput().check();await page.waitForFunction(()=>window.__nightDrive.state.tempoCruise);
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().vibe.active);
  check('the actual loaded MP3 engages tempo cruise with sufficient rhythmic confidence');
  const oldTrack=(await diagnostics()).audio.vibe.trackId;
  await page.locator('#audio-file').setInputFiles(fixture);
  await page.waitForFunction(track=>window.__nightDrive.diagnostics().audio.vibe.trackId!==track,oldTrack);
  await page.waitForFunction(()=>!window.__nightDrive.state.tempoCruise);
  assert.equal(await page.evaluate(()=>window.__vibeTestMedia[0].paused),true);
  await act('park');
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.vibe.status==='ready');
  knownSong=(await diagnostics()).audio.vibe;
  assert.ok(Math.abs(knownSong.bpm-120)<1.1);assert.ok(knownSong.confidence>=.25);assert.ok(knownSong.trackId!==oldTrack);assert.equal(knownSong.title,fixture.name);
  check('replacing the song stops the old media, invalidates its beat analysis, cancels tempo cruise, and analyzes a known 120 BPM WAV');

  await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.vibe.playing);
  const pulse=await page.evaluate(async()=>{
    const a=window.__nightDrive,media=window.__vibeTestMedia.at(-1),sample=async(time)=>{media.currentTime=time;await new Promise(resolve=>media.addEventListener('seeked',resolve,{once:true}));return{...a.audio.vibeFrame(a.state)};};
    return{near:await sample(.225),between:await sample(.49),repeat:await sample(2.225)};
  });
  assert.ok(pulse.near.beat>.5);assert.ok(pulse.between.beat<.25);assert.ok(pulse.repeat.beat>.5);
  check('known beats peak at the actual song phase, decay between beats, and resynchronize immediately after a media seek');
  await page.screenshot({path:'evidence/vibe-ui.png'});

  // Observe the first controller update, before physics: the pedals must remove
  // tempo ownership and ordinary cruise in the same frame, not after release.
  await page.evaluate(()=>{
    const v=window.__nightDrive.vibeDrive;window.__vibeOriginalUpdate=v.update;
    v.update=function(s,dt,input,frame){const result=window.__vibeOriginalUpdate(s,dt,input,frame);if(Math.abs(input.throttle||0)>.02)window.__vibePedalFrame={...v.diagnostics(),cruise:s.cruise,throttle:input.throttle};return result;};
  });
  for(const pedal of ['ArrowUp','ArrowDown']){
    await act('park');await page.getByRole('button',{name:'Start night drive'}).click();
    await page.waitForFunction(()=>window.__nightDrive.state.speed>2);
    const originalTarget=(await state()).targetSpeed;
    await tempoInput().check();await page.waitForFunction(()=>window.__nightDrive.diagnostics().vibe.active);
    await page.evaluate(()=>{window.__vibePedalFrame=null;document.activeElement?.blur();});await page.keyboard.down(pedal);
    await page.waitForFunction(()=>window.__vibePedalFrame);
    const override=await page.evaluate(()=>window.__vibePedalFrame);
    assert.equal(override.tempoCruise,false);assert.equal(override.cruise,false);assert.equal(override.status,'pedal-override');
    await page.keyboard.up(pedal);await page.waitForTimeout(300);
    const released=await state();assert.equal(released.tempoCruise,false);assert.equal(released.cruise,false);assert.equal(released.targetSpeed,originalTarget);
    check(`${pedal} overrides tempo cruise before physics in the same frame, and releasing the pedal cannot restart it`);
  }
  await page.evaluate(()=>window.__nightDrive.vibeDrive.update=window.__vibeOriginalUpdate);
  await act('park');await page.getByRole('button',{name:'Start night drive'}).click();
  await page.waitForFunction(()=>window.__nightDrive.state.speed>2);
  const ordinaryTarget=(await state()).targetSpeed;
  await tempoInput().check();await page.waitForFunction(()=>window.__nightDrive.diagnostics().vibe.active);
  await tempoInput().uncheck();assert.equal((await state()).targetSpeed,ordinaryTarget);assert.equal((await state()).cruise,true);
  check('ordinary driving remains available and switching tempo off restores the prior engaged cruise target');
  await act('park');

  neonSamples=await page.evaluate(async()=>{
    const a=window.__nightDrive,loop=a.renderer.getAnimationLoop(),pose={...a.state};
    const camera={position:a.camera.position.toArray(),quaternion:a.camera.quaternion.toArray()},neon=a.neonCabin;
    await a.renderer.setAnimationLoop(null);
    try{
      const settle=(values)=>{Object.assign(pose,values);for(let i=0;i<180;i++)neon.update(pose,1/30,{},false);return neon.diagnostics();};
      neon.setEnabled(true);const amber=settle({x:0,z:-7.5,heading:0}),turned=settle({heading:Math.PI}),cyan=settle({x:0,z:-73.7,heading:0});
      const parked=settle({}),parkedAgain=settle({});neon.setEnabled(false);const off=settle({});
      neon.setQuality(true);neon.setEnabled(true);const low=settle({});
      neon.setQuality(false);neon.setEnabled(a.state.neonCabin);settle({x:a.state.x,z:a.state.z,heading:a.state.heading});
      return{amber,turned,cyan,parked,parkedAgain,off,low,cameraBefore:camera,cameraAfter:{position:a.camera.position.toArray(),quaternion:a.camera.quaternion.toArray()}};
    }finally{await a.renderer.setAnimationLoop(loop);}
  });
  assert.equal(neonSamples.amber.sourceMode,'authored city emissive geometry');assert.ok(neonSamples.amber.sourceCount>0);assert.equal(neonSamples.amber.lightCount,2);assert.equal(neonSamples.amber.passes,0);assert.equal(neonSamples.amber.shadows,false);
  assert.notDeepEqual(neonSamples.amber.lights,neonSamples.cyan.lights);assert.notDeepEqual(neonSamples.amber.lights,neonSamples.turned.lights);
  assert.deepEqual(neonSamples.parked.lights,neonSamples.parkedAgain.lights);assert.ok(neonSamples.off.lights.every(light=>light.intensity===0));assert.equal(neonSamples.low.low,true);assert.ok(neonSamples.low.updateHz<10);assert.deepEqual(neonSamples.cameraBefore,neonSamples.cameraAfter);
  check('authored neon signs produce different passing colors and window exposure, remain steady while parked, turn off, and honor reduced-effects budgets without moving the view');
  desktopResult=await diagnostics();

  await page.goto(`${url}?xrtest=1`);await ready();await page.locator('#audio-file').setInputFiles(fixture);await beatInput().check();
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.vibe.status==='ready');
  await page.locator('[data-action="ignition"]').click();await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.vibe.playing);
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>12);
  const xrStart=await diagnostics();assert.equal(xrStart.xr.views,2);assert.equal(xrStart.xr.controllers,2);assert.deepEqual(xrStart.xr.worldScale,[1,1,1]);
  const viewBefore=await page.evaluate(()=>({camera:window.__nightDrive.camera.position.toArray(),quaternion:window.__nightDrive.camera.quaternion.toArray(),rig:window.__nightDrive.rig.position.toArray(),rigQuaternion:window.__nightDrive.rig.quaternion.toArray()}));
  await xrPress('beatVisuals');assert.equal((await state()).beatVisuals,false);await xrPress('beatVisuals');assert.equal((await state()).beatVisuals,true);
  await xrPress('neonCabin');assert.equal((await state()).neonCabin,false);await xrPress('neonCabin');assert.equal((await state()).neonCabin,true);
  await xrPress('tempoCruise');assert.equal((await state()).tempoCruise,true);assert.equal((await state()).speed,0);assert.equal((await state()).gear,'P');
  check('IWER stereo frames and both controllers run; all three physical Vibe switches work by controller ray, and arming Tempo while parked stays parked');
  await xrPress('cruise');await page.waitForFunction(()=>window.__nightDrive.diagnostics().vibe.active);
  await page.evaluate(()=>window.__xrDevice.controllers.right.updateAxes('thumbstick',0,-1));await page.waitForFunction(()=>!window.__nightDrive.state.tempoCruise);
  await page.evaluate(()=>window.__xrDevice.controllers.right.updateAxes('thumbstick',0,0));await page.waitForTimeout(200);assert.equal((await state()).cruise,false);
  await xrPress('tempoCruise');await xrPress('cruise');await page.waitForFunction(()=>window.__nightDrive.diagnostics().vibe.active);
  await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('b-button',1));await page.waitForTimeout(120);await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('b-button',0));
  assert.equal((await state()).tempoCruise,false);assert.equal((await state()).speed,0);
  await xrPress('tempoCruise');await xrPress('cruise');await page.waitForFunction(()=>window.__nightDrive.diagnostics().vibe.active);
  check('VR pedals and B parking cancel Tempo, and physical switches can explicitly re-enable and engage it afterward');
  const viewAfter=await page.evaluate(()=>({camera:window.__nightDrive.camera.position.toArray(),quaternion:window.__nightDrive.camera.quaternion.toArray(),rig:window.__nightDrive.rig.position.toArray(),rigQuaternion:window.__nightDrive.rig.quaternion.toArray()}));
  assert.deepEqual(viewAfter,viewBefore);check('Vibe effects leave the tracked VR camera and seated rig transforms unchanged');
  await page.screenshot({path:'evidence/vibe-emulated-stereo.png'});xrResult=await diagnostics();
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);
  assert.equal((await state()).speed,0);assert.equal((await state()).tempoCruise,false);
  assert.deepEqual(errors,[]);assert.deepEqual(failedRequests,[]);
  const result={testedAt:new Date().toISOString(),browser:'Installed Chrome, normal sandbox; IWER Quest 3 simulation',checks,actualSong,knownSong,neonSamples,desktop:desktopResult,xr:xrResult,errors,failedRequests,limitations:['IWER emulation verifies stereo, controller activation and stable transforms, not physical headset comfort or audio output.','No headset FPS claim; sign lighting comparisons isolate real authored anchors from motion and media-time changes.']};
  await fs.writeFile('evidence/vibe-tests.json',JSON.stringify(result,null,2));
  console.log(JSON.stringify({checks:checks.length,actualSong:actualSong.frame,knownSong,neonSources:neonSamples.amber.sourceCount,xr:{views:xrResult.xr.views,controllers:xrResult.xr.controllers},errors,failedRequests},null,2));
}catch(error){
  await page.screenshot({path:'evidence/vibe-test-failure.png'}).catch(()=>{});
  const snapshot=await diagnostics().catch(()=>null);
  await fs.writeFile('evidence/vibe-tests-failure.json',JSON.stringify({testedAt:new Date().toISOString(),checks,errors,failedRequests,snapshot,error:error.stack},null,2));
  console.error(JSON.stringify({checks,errors,failedRequests,snapshot},null,2));throw error;
}finally{await browser.close();}
