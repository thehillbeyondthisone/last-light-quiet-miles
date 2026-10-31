import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

// Functional emulation checks the PC recording pipeline. It does not benchmark a Quest.
const origin=new URL(process.env.XR_LITE_URL||'http://127.0.0.1:5197/xr-lite.html');
const output='evidence/quest3-usb-browser-tests.json';
const result={
  testedAt:new Date().toISOString(),
  runtime:'Installed Chrome / IWER Quest 3 emulation',
  checks:[],errors:[],failedRequests:[],
  limitations:['These checks verify recording and control behavior. They do not establish physical Quest GPU time, compositor performance, thermals, or comfort.'],
};
let browser;
let page;
const posts=[];
try{
  const statusResponse=await fetch(new URL('/__quest/status',origin));
  assert.equal(statusResponse.status,200,'XR Lite profiling server must be running');
  const server=await statusResponse.json();
  assert.equal(server.app,'xr-lite-quest-dev');
  assert.equal(server.schemaVersion,1);
  result.server=server;
  result.checks.push('local profiling server identifies itself');

  browser=await chromium.launch({
    executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless:true,chromiumSandbox:true,
    ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings'],
  });
  page=await browser.newPage({viewport:{width:1280,height:800}});
  page.on('pageerror',error=>result.errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
  page.on('response',response=>{if(response.status()>=400)result.failedRequests.push({url:response.url(),status:response.status()});});
  page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname==='/__quest/profile')posts.push(request.postDataJSON());});

  const url=new URL(origin);url.searchParams.set('xrtest','1');url.searchParams.delete('profile');
  await page.goto(url.href);
  await page.waitForFunction(()=>window.__xrLite?.ready,null,{timeout:90000});
  assert.equal(await page.evaluate(()=>isSecureContext),true,'loopback must provide a secure context for WebXR');
  const initial=await page.evaluate(()=>window.__xrLite.profiling.status());
  result.initial=initial;
  assert.equal(initial.recording??initial.active,false,'recording must be opt-in');
  await page.waitForTimeout(350);
  assert.equal(posts.length,0,'ordinary development must not upload profile records');
  const desktop=await page.evaluate(()=>window.__xrLite.dev.startBenchmark({route:'highway',detail:'comfort'}));
  assert.equal(desktop.ok,false,'desktop must not be accepted as an immersive headset benchmark');
  assert.equal(await page.evaluate(()=>window.__xrLite.state.gear),'P');
  result.checks.push('secure localhost; recording is opt-in; desktop benchmark rejected and parked');

  url.searchParams.set('profile','1');
  await page.goto(url.href);
  await page.waitForFunction(()=>window.__xrLite?.ready,null,{timeout:90000});
  const auto=await page.evaluate(()=>window.__xrLite.profiling.status());
  assert.equal(auto.recording??auto.active,true,'profile=1 must enable recording');
  await page.evaluate(()=>window.__xrLite.profiling.stop());
  result.checks.push('profile=1 enables recording');

  await page.locator('#enter-vr').click();
  await page.waitForFunction(()=>window.__xrLite.xr.diagnostics().frames>15,null,{timeout:30000});
  assert.equal(await page.evaluate(()=>window.__xrLite.xr.diagnostics().views),2);
  const detail=await page.evaluate(()=>window.__xrLite.dev.setDetail('clear'));
  assert.equal(detail.ok,false);
  assert.equal(detail.needsReentry,true,'framebuffer detail changes must require re-entry');
  assert.equal(await page.locator('#detail').inputValue(),'comfort');
  const start=await page.evaluate(()=>window.__xrLite.dev.startBenchmark({route:'highway',detail:'comfort'}));
  assert.equal(start.ok,true,'visible immersive session must accept the benchmark');
  const recording=await page.evaluate(()=>window.__xrLite.profiling.start({label:'browser-pipeline-check',warmupSeconds:0}));
  result.recording=recording;
  const id=recording.id;
  assert.match(id,/^[A-Za-z0-9_-]+$/);
  await page.evaluate(()=>window.__xrLite.profiling.mark('browser-test-marker'));
  const startTravel=await page.evaluate(()=>window.__xrLite.state.travel);
  await page.waitForFunction(travel=>window.__xrLite.state.travel>travel+1,startTravel,{timeout:30000});
  await page.waitForTimeout(1200);
  result.summary=await page.evaluate(()=>window.__xrLite.profiling.stop());
  assert.equal(result.summary.transport.uploadFailures,0,'capture must upload successfully');
  assert.equal(result.summary.transport.queuedRecords,0,'stop must drain queued records');
  const stopped=await page.evaluate(()=>window.__xrLite.dev.stopBenchmark());
  assert.equal(stopped.ok,true);
  assert.equal(await page.evaluate(()=>window.__xrLite.state.gear),'P');
  result.checks.push('stereo entry, guarded detail changes, guided benchmark, marker, and immediate parking');

  const log=path.join('evidence','quest3-usb',`${id}.ndjson`);
  const records=(await fs.readFile(log,'utf8')).split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
  assert.equal(records[0].type,'header');
  assert.ok(records.some(record=>record.type==='end'),'stop must persist the final report record');
  const samples=records.flatMap(record=>record.samples||[]);
  assert.ok(samples.some(sample=>sample.presenting&&sample.visible&&sample.intervalMs>0),'recorded log must contain visible immersive frames');
  assert.ok(records.some(record=>record.events?.some(event=>event.label==='browser-test-marker'||event.detail?.label==='browser-test-marker')),'marker must reach the PC log');
  assert.ok(posts.length<samples.length/2,'profile uploads must batch frames');
  const {summarizeProfileRecords}=await import('../tools/quest/report.mjs');
  result.report=summarizeProfileRecords(records);
  assert.ok(result.report.xrSteady.frames>0,'report must distinguish visible immersive steady frames');
  assert.equal(result.report.desktopVisible.frames,0,'the headset benchmark report must exclude desktop frames');
  result.log=log;
  result.checks.push('browser POST reaches disk as NDJSON and offline report summarizes it; uploads are batched');

  await page.evaluate(()=>window.__xrLite.renderer.xr.getSession().end());
  await page.waitForFunction(()=>!window.__xrLite.xr.diagnostics().presenting);
  assert.equal(await page.evaluate(()=>window.__xrLite.state.gear),'P');
  assert.deepEqual(result.errors,[]);
  assert.deepEqual(result.failedRequests,[]);
}catch(error){
  result.error=error.stack;
  if(page)result.final=await page.evaluate(()=>window.__xrLite?.diagnostics()).catch(()=>null);
  process.exitCode=1;
}finally{
  await fs.mkdir(path.dirname(output),{recursive:true});
  await fs.writeFile(output,JSON.stringify(result,null,2));
  await browser?.close();
  console.log(JSON.stringify({
    passed:!result.error,checks:result.checks,errors:result.errors,
    failedRequests:result.failedRequests,steadyFrames:result.report?.xrSteady.frames,
    error:result.error,evidence:output,
  },null,2));
}
