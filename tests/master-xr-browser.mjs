import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const result={checks:[],errors:[],requests:[],limitations:['IWER emulated Quest 3 stereo. Native headset fit, frame rate and controller feel require hardware verification.']};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('response',response=>{if(response.status()>=400)result.requests.push({url:response.url(),status:response.status()});});
try{
  await page.goto(new URL('?scene=journey&car=master&xrtest=1',origin).href);
  await page.waitForFunction(()=>window.__nightDrive?.ready||document.querySelector('#startup-status')?.textContent.startsWith('Could not load'),null,{timeout:180000});
  assert.ok(await page.evaluate(()=>window.__nightDrive?.ready));
  await page.locator('#enter-vr').click();
  await page.waitForFunction(()=>{const a=window.__nightDrive;return a.xr.diagnostics().presenting&&a.xr.diagnostics().views===2&&a.xr.diagnostics().frames>45&&a.asyncCompile.pending===0;},null,{timeout:120000});
  result.checks.push('The rebuilt cockpit enters emulated stereo with both eyes and completed shader variants');
  await page.evaluate(()=>{const a=window.__nightDrive;if(!a.state.ignition)a.activate('ignition');a.activate('gearD');a.activate('cruise');a.activate('wipers');});
  await page.waitForFunction(()=>window.__nightDrive.state.speed>8,null,{timeout:20000});
  await page.waitForTimeout(1500);
  result.stereo=await page.evaluate(()=>window.__nightDrive.diagnostics());
  assert.equal(result.stereo.xr.views,2);
  assert.ok(result.stereo.atmosphere.reflectionUpdates.every(count=>count>0));
  assert.ok(result.stereo.windshield);
  assert.ok(result.stereo.state.travel>1);
  await page.screenshot({path:'evidence/game-ready-stereo.png'});
  result.checks.push('Cruise, windshield rain and both reflection targets remain active while driving in stereo');
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);
  await page.evaluate(()=>window.__nightDrive.activate('park'));
  result.checks.push('Leaving stereo returns to the desktop cockpit');
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.requests,[]);
  console.log(JSON.stringify({checks:result.checks,errors:result.errors,requests:result.requests}));
}catch(error){result.failure=error.stack;await page.screenshot({path:'evidence/game-ready-xr-failure.png'}).catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/game-ready-xr.json',JSON.stringify(result,null,2));await browser.close();}
