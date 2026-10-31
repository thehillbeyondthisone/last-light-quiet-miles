import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const url='http://127.0.0.1:5196/?xrtest=1';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1920,height:1080}}),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));
const tape=()=>page.locator('[data-action="tape"]').click();
const diagnostic=()=>page.evaluate(()=>window.__nightDrive.diagnostics().audio);
const sampleRate=8000,samples=sampleRate*2,wav=Buffer.alloc(44+samples*2);
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(sampleRate,24);wav.writeUInt32LE(sampleRate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(samples*2,40);
for(let i=0;i<samples;i++)wav.writeInt16LE(Math.round(Math.sin(i/sampleRate*220*Math.PI*2)*1400),44+i*2);
const file={name:'generated-audio-check.wav',mimeType:'audio/wav',buffer:wav};
try{
  await page.goto(url);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await page.evaluate(()=>{
    const NativeAudio=window.Audio;
    window.__media=[];window.__denyNextTapePlay=true;
    window.Audio=function(...args){
      const media=new NativeAudio(...args),play=media.play.bind(media);window.__media.push(media);
      media.play=()=>{window.__playWasActivated=navigator.userActivation.isActive;
        if(window.__denyNextTapePlay){window.__denyNextTapePlay=false;return Promise.reject(new DOMException('Test: first playback blocked','NotAllowedError'));}
        return play();};return media;
    };
  });
  await page.locator('#audio-file').setInputFiles(file);await tape();
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.error===true);
  assert.equal(await page.evaluate(()=>window.__playWasActivated),true);
  assert.equal((await diagnostic()).decodeError,false);checks.push('media play is called within the desktop user gesture; simulated policy block is distinguishable from decode failure');
  await tape();await tape();
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.mediaPaused===false);
  assert.equal((await diagnostic()).error,false);checks.push('blocked playback retries successfully through pause/play without reimporting the file');
  await page.waitForFunction(()=>!window.__nightDrive.diagnostics().audio.pending);
  const before=await page.evaluate(()=>window.__media[0].currentTime);await page.waitForTimeout(250);
  assert.ok(await page.evaluate(()=>window.__media[0].currentTime)>before);checks.push('actual imported WAV media clock advances');
  await tape();await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.mediaPaused===true);checks.push('pause stops actual media');
  await page.locator('#audio-file').setInputFiles({...file,name:'replacement-audio-check.wav'});
  await tape();await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.mediaPaused===false);
  assert.equal(await page.evaluate(()=>window.__media[0].paused),true);checks.push('file replacement stops the previous tape and plays the new tape');
  await page.locator('[data-action="volUp"]').click();assert.ok(Math.abs((await diagnostic()).volume-.33)<.001);
  await page.locator('#mute').click();assert.equal((await diagnostic()).volume,0);await page.locator('#mute').click();assert.ok((await diagnostic()).volume>0);checks.push('volume and mute apply to imported media');
  await tape();await tape();await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.mediaPaused===false);
  assert.equal((await diagnostic()).error,false);checks.push('rapid pause/resume does not latch an AbortError');
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>12);
  assert.equal((await diagnostic()).mediaPaused,false);assert.equal(await page.locator('label.file-button:has(#audio-file)').isVisible(),false);checks.push('emulated VR entry retains local tape playback and hides the desktop file picker');
  await page.evaluate(()=>{
    const a=window.__nightDrive,d=window.__xrDevice,target=a.targets.find(t=>t.userData.action==='tape');
    const position=target.getWorldPosition(a.seat.clone());a.rig.worldToLocal(position);
    d.controllers.right.position.set(d.position.x+position.x,d.position.y+position.y,d.position.z+position.z+.24);
    d.controllers.right.quaternion.set(0,0,0,1);
  });await page.waitForTimeout(200);
  async function trigger(){await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',1));await page.waitForTimeout(100);await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',0));await page.waitForTimeout(100);}
  await trigger();assert.equal((await diagnostic()).mediaPaused,true);await trigger();await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.mediaPaused===false);checks.push('emulated controller trigger pauses and resumes the imported tape through the physical PLAY target');
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);
  assert.deepEqual(errors,[]);
  const result={testedAt:new Date().toISOString(),browser:'Installed Chrome; isolated headless session; VR via IWER simulation',checks,errors,limitations:['A simulated NotAllowedError verifies recovery; this is not a native headset audio test.','WAV playback, media clock and simulated VR cassette triggers verified; physical speaker and Steam Link audibility unverified.']};
  await fs.writeFile('evidence/audio-tests.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await browser.close();}
