import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));
const audio=()=>page.evaluate(()=>window.__nightDrive.diagnostics().audio);
try{
  await page.goto('http://127.0.0.1:5196/?xrtest=1');await page.waitForFunction(()=>window.__nightDrive?.ready);
  assert.equal(await page.locator('#tape-name').innerText(),'NSANE (REDUX)');await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.mediaDuration>0&&window.__nightDrive.diagnostics().audio.mediaTime>.2);
  const playing=await audio();assert.equal(playing.error,false);assert.equal(playing.mediaPaused,false);checks.push('user MP3 is preloaded without file picker, decodes and advances its media clock');
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>20);
  assert.equal((await audio()).mediaPaused,false);assert.ok((await audio()).mediaTime>playing.mediaTime);checks.push('actual MP3 playback survives emulated stereo entry at 1280x720');
  async function aim(id){await page.evaluate(id=>{const a=window.__nightDrive,d=window.__xrDevice,t=a.targets.find(t=>t.userData.action===id),p=t.getWorldPosition(a.seat.clone());a.rig.worldToLocal(p);d.controllers.right.position.set(d.position.x+p.x,d.position.y+p.y,d.position.z+p.z+.24);d.controllers.right.quaternion.set(0,0,0,1);},id);await page.waitForTimeout(150);}
  async function trigger(){await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',1));await page.waitForTimeout(100);await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',0));await page.waitForTimeout(100);}
  await aim('tape');await trigger();assert.equal((await audio()).mediaPaused,true);await trigger();await page.waitForFunction(()=>window.__nightDrive.diagnostics().audio.mediaPaused===false);checks.push('controller PLAY target pauses and resumes the actual MP3');
  const volume=(await audio()).volume;await aim('volUp');await trigger();assert.ok((await audio()).volume>volume);checks.push('controller volume changes apply to actual MP3');
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);await page.waitForTimeout(300);
  assert.equal((await audio()).mediaPaused,false);assert.equal((await audio()).error,false);assert.equal(await page.evaluate(()=>Number.isFinite(window.__nightDrive.state.speed)),true);assert.deepEqual(errors,[]);checks.push('session exit retains music and finite simulation/audio state');
  const result={testedAt:new Date().toISOString(),chosenFile:'nsane-redux [usesuno.com].mp3',matchBasis:'Filename only; not authenticated against Suno link',checks,playing,final:await audio(),errors,limitations:['IWER stereo/controller tests use a simulation-only framebuffer adapter.','Physical headset audibility and Steam Link routing still await the user listening.']};await fs.writeFile('evidence/fidelity-music-tests.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await browser.close();}
