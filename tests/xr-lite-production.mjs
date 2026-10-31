// Check the actual static package, including its emulator exclusion and public entry.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.XR_LITE_URL||process.argv[2]||'http://127.0.0.1:5198/');
url.searchParams.set('route','city');url.searchParams.set('xrtest','1');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const result={testedAt:new Date().toISOString(),url:url.href,checks:[],errors:[],failedRequests:[],requests:[],limitations:['Desktop verification does not measure physical Quest 3 performance or comfort.']};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)result.failedRequests.push({url:response.url(),status:response.status()});});
page.on('request',request=>{if(!request.url().startsWith('data:'))result.requests.push(request.url());});
try{
  await page.goto(url.href,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__xrLite?.ready,null,{timeout:90000});
  result.initial=await page.evaluate(()=>({diagnostics:window.__xrLite.diagnostics(),gear:window.__xrLite.state.gear,emulator:!!window.__xrDevice,route:document.querySelector('#route').value}));
  assert.equal(result.initial.emulator,false,'published code must not install the emulator even with xrtest=1');
  assert.equal(result.initial.route,'city','root entry preserves a shared route choice');
  assert.equal(result.initial.gear,'P');assert.equal(result.initial.diagnostics.postPasses,0);assert.equal(result.initial.diagnostics.reflectionPasses,0);
  assert.equal(result.initial.diagnostics.framebufferScale,.7);
  result.checks.push('static entry preserves route, starts parked and excludes the development emulator');
  await page.locator('#start-drive').click();
  await page.waitForFunction(()=>window.__xrLite.state.travel>12,null,{timeout:20000});
  result.driving=await page.evaluate(()=>({travel:window.__xrLite.state.travel,contacts:window.__xrLite.state.contacts||0,guide:window.__xrLite.cruiseGuide.diagnostics()}));
  assert.equal(result.driving.contacts,0);assert.equal(result.driving.guide.active,true);assert.equal(result.driving.guide.route,'city');
  await page.locator('#park').click();
  assert.equal(await page.evaluate(()=>window.__xrLite.state.speed),0);
  result.checks.push('the published Start drive follows the harbor route and Park stops immediately');
  await page.locator('#detail').selectOption('clear');assert.equal(await page.evaluate(()=>window.__xrLite.diagnostics().framebufferScale),.85);
  await page.waitForTimeout(200); // Let the throttled physical cluster show the parked state.
  await page.screenshot({path:'evidence/xr-lite-production.png'});
  result.final=await page.evaluate(()=>window.__xrLite.diagnostics());
  assert.ok(result.final.calls<90,`desktop draw budget: ${result.final.calls}`);assert.ok(result.final.triangles<90000,`desktop triangle budget: ${result.final.triangles}`);
  const forbidden=result.requests.filter(value=>/\.(glb|gltf|ktx2|hdr|mp3|mp4|wasm)(?:[?#]|$)|butterchurn|iwer|emulatorFramebuffer/i.test(value));
  assert.deepEqual(forbidden,[]);assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
  result.checks.push('render budget holds, with no full-game assets, emulator downloads, browser errors or failed requests');
}catch(error){result.error=error.stack;throw error;}
finally{await fs.mkdir('evidence',{recursive:true});await fs.writeFile('evidence/xr-lite-production-tests.json',JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify(result,null,2));}
