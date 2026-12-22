import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage(),errors=[],checks=[];
page.on('pageerror',error=>errors.push(error.message));
const diagnostic=()=>page.evaluate(()=>window.winampAudio.audio.diagnostics());
const click=id=>page.locator(`[data-action="${id}"]`).click();
const sampleRate=8000,seconds=12,samples=sampleRate*seconds,wav=Buffer.alloc(44+samples*2);
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
wav.writeUInt32LE(sampleRate,24);wav.writeUInt32LE(sampleRate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(samples*2,40);
for(let i=0;i<samples;i++)wav.writeInt16LE(Math.round(Math.sin(i/sampleRate*220*Math.PI*2)*1400),44+i*2);
try{
  await page.goto(new URL('tests/winamp-audio-scene.html',origin).href);await page.waitForFunction(()=>window.winampAudio);
  await page.locator('#audio-file').setInputFiles({name:'winamp-transport-check.wav',mimeType:'audio/wav',buffer:wav});
  await page.waitForFunction(()=>window.winampAudio.audio.diagnostics().mediaDuration===12);
  await click('winampPlay');await page.waitForFunction(()=>window.winampAudio.audio.diagnostics().mediaTime>.1);
  assert.equal((await diagnostic()).routedThroughHeadUnit,true);checks.push('generated local WAV plays through the actual head-unit audio graph');
  await click('winampPlay');await page.waitForTimeout(100);assert.equal((await diagnostic()).mediaPaused,false);
  await click('winampSeek10');await page.waitForFunction(()=>{const d=window.winampAudio.audio.diagnostics();return d.mediaTime>=6&&d.mediaTime<6.6;});
  const seek=await diagnostic();assert.ok(seek.mediaTime>=6&&seek.mediaTime<6.6);assert.equal(seek.mediaPaused,false);checks.push('50% seek moves native playback to halfway through a 12-second WAV while playing');
  await click('winampPause');await click('winampPause');await page.waitForFunction(()=>window.winampAudio.audio.diagnostics().mediaPaused);
  const paused=(await diagnostic()).mediaTime;await page.waitForTimeout(160);assert.ok(Math.abs((await diagnostic()).mediaTime-paused)<.02);checks.push('repeated Pause keeps actual media paused at the same position');
  await click('winampSeek10');await page.waitForFunction(()=>Math.abs(window.winampAudio.audio.diagnostics().mediaTime-6)<.02);assert.equal((await diagnostic()).mediaPaused,true);checks.push('50% seek also moves paused media without resuming');
  await click('winampStop');await click('winampStop');await page.waitForFunction(()=>window.winampAudio.audio.diagnostics().mediaTime<.02);
  assert.equal((await diagnostic()).mediaPaused,true);assert.equal(await page.evaluate(()=>window.winampAudio.state.tapeIndex),0);checks.push('repeated Stop resets the actual media clock to 0 without ejecting');
  await click('winampPlay');await page.waitForFunction(()=>window.winampAudio.audio.diagnostics().mediaTime>.1);assert.equal((await diagnostic()).error,false);checks.push('Play resumes actual media after Stop');
  assert.deepEqual(errors,[]);await fs.writeFile('evidence/winamp-audio-tests.json',JSON.stringify({checks,errors,seek},null,2));console.log(JSON.stringify({checks,errors,seekTime:seek.mediaTime},null,2));
}finally{await browser.close();}
