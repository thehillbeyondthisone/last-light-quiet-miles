// Regression: entering emulated XR with rain switched off must render without errors.
// Usage: node tests/xr-rain-off.mjs  (NIGHT_DRIVE_URL overrides; scene via ?scene=)
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/?scene=journey');url.searchParams.set('xrtest','1');url.searchParams.set('debug','1');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const result={testedAt:new Date().toISOString(),url:url.href,checks:[],errors:[],warnings:[],limitations:['IWER emulation, not a physical headset.']};
page.on('pageerror',e=>result.errors.push(e.stack||e.message));
page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text());else if(m.type()==='warning')result.warnings.push(m.text());});
const diag=()=>page.evaluate(()=>{const a=window.__nightDrive;return {rain:a.state.rain,xr:a.xr.diagnostics()};});
try{
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await page.locator('[data-action="ignition"]').first().click();
  // Same entry as speed-browser.mjs: rain and windshield fog off, then a few desktop seconds so the glass dries.
  await page.evaluate(()=>{Object.assign(window.__nightDrive.state,{rain:false,fog:0});});
  await page.waitForTimeout(4000);
  assert.equal((await diag()).rain,false);
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>60,null,{timeout:60000});
  result.rainOff=await diag();
  result.checks.push('XR entered with rain off and rendered 60 frames');
  // Toggle back on and off inside XR to exercise both transitions.
  await page.evaluate(()=>{window.__nightDrive.state.rain=true;});await page.waitForTimeout(800);
  await page.evaluate(()=>{window.__nightDrive.state.rain=false;});await page.waitForTimeout(800);
  result.toggled=await diag();
  result.checks.push('rain toggled on and off while presenting');
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);
  assert.deepEqual(result.errors,[]);
  result.checks.push('no page or console errors');
}catch(error){result.error=error.stack;throw error;}
finally{
  await fs.mkdir('evidence',{recursive:true});
  await fs.writeFile('evidence/xr-rain-off-tests.json',JSON.stringify(result,null,2));
  await browser.close();console.log(JSON.stringify({checks:result.checks,errors:result.errors.slice(0,8),error:result.error?.split('\n')[0]},null,2));
}
