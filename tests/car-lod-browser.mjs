import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const sha=async file=>createHash('sha256').update(await fs.readFile(file)).digest('hex');
const source='public/models/z31-master.glb';
const report={testedAt:new Date().toISOString(),checks:[],errors:[],httpErrors:[],failedRequests:[],lodRequests:[],cases:[],sampleSeconds:6,
  limitations:['Garage distance results measure the exterior inspection page. The seated player cockpit retains full detail.','Short headless browser timings do not establish headset refresh rate.']};
const check=name=>{report.checks.push(name);console.log(name);};
const summarize=values=>{
  const sorted=[...values].sort((a,b)=>a-b);
  return {mean:values.reduce((a,b)=>a+b,0)/values.length,median:sorted[Math.floor(values.length*.5)],
    p95:sorted[Math.floor(values.length*.95)],sampleCount:values.length};
};
await fs.mkdir('evidence',{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
page.on('pageerror',error=>report.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')report.errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)report.httpErrors.push({url:response.url(),status:response.status()});});
page.on('requestfailed',request=>report.failedRequests.push({url:request.url(),error:request.failure()?.errorText}));
page.on('request',request=>{if(/\/models\/z31-master-lod[12]\.glb(?:\?|$)/.test(request.url()))report.lodRequests.push(request.url());});

async function sample(name,distance,enabled,level){
  await page.evaluate(({distance,enabled})=>{const api=window.__z31Garage;api.setLodEnabled(enabled);api.setCameraDistance(distance);},{distance,enabled});
  await page.waitForFunction(expected=>{
    const state=window.__z31Garage.diagnostics();
    const failed=state.assets.find(asset=>asset.error);
    if(failed)throw new Error(failed.url+': '+failed.error);
    return state.level===expected&&!state.assets.some(asset=>asset.pending);
  },level,{timeout:90000});
  // Warm the newly visible material set before taking fresh frame intervals.
  await page.waitForTimeout(1500);
  await page.evaluate(()=>window.__z31Garage.resetFrameStats());
  const raw=await page.evaluate(()=>new Promise(resolve=>{
    const intervals=[],calls=[],triangles=[];let start=0,last=0;
    function frame(now){
      if(!start)start=now;
      if(last){const state=window.__z31Garage.diagnostics();intervals.push(now-last);calls.push(state.calls);triangles.push(state.renderTriangles);}
      last=now;
      if(now-start<6000)requestAnimationFrame(frame);
      else resolve({intervals,calls,triangles,elapsed:now-start});
    }
    requestAnimationFrame(frame);
  }));
  const diagnostics=await page.evaluate(()=>window.__z31Garage.diagnostics());
  assert.equal(diagnostics.level,level,name);
  assert.ok(Math.abs(diagnostics.distance-distance)<.01,name+' camera distance');
  assert.ok(diagnostics.frameMs?.sampleCount>10,name+' frame samples');
  assert.ok(diagnostics.highTriangles>10000,name+' full authored triangle count');
  assert.ok(diagnostics.renderTriangles>0,name+' rendered geometry');
  if(level===0)assert.equal(diagnostics.activeTriangles,diagnostics.highTriangles);
  const screenshot=`evidence/car-lod-${name}.png`;
  await page.screenshot({path:screenshot});
  const frameMs=summarize(raw.intervals);
  const measurement={fps:1000/frameMs.mean,frameMs,calls:summarize(raw.calls),renderTriangles:summarize(raw.triangles),elapsed:raw.elapsed,intervals:raw.intervals};
  const result={name,distance,enabled,diagnostics,measurement,screenshot,screenshotSha256:await sha(screenshot)};
  report.cases.push(result);
  console.log(JSON.stringify({name,distance,level,fps:measurement.fps,frameMs:measurement.frameMs,triangles:diagnostics.renderTriangles,calls:diagnostics.calls}));
  return result;
}

try{
  report.sourceSha256Before=await sha(source);
  report.authored=JSON.parse(await fs.readFile('public/models/z31-master-lods.json','utf8'));
  assert.equal(report.authored.sourceFullAssetSha256,report.sourceSha256Before,'LOD authoring preserved the full-detail source asset');
  for(const level of report.authored.levels){
    assert.equal(await sha('public'+level.url),level.sha256,'Authored LOD hash '+level.level);
  }
  await page.goto(new URL('master.html?debug=1',origin).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__z31Master&&window.__z31Garage,null,{timeout:120000});
  const nearOff=await sample('near-off',7,false,0);
  const nearOn=await sample('near-on',7,true,0);
  assert.equal(report.lodRequests.length,0,'No distance asset requested for either near case');
  assert.equal(nearOn.diagnostics.activeTriangles,nearOff.diagnostics.activeTriangles);
  assert.equal(nearOn.diagnostics.renderTriangles,nearOff.diagnostics.renderTriangles);
  check('At 7m both modes render full authored cockpit detail with no LOD asset requests');

  const middleOff=await sample('middle-off',20,false,0);
  const middleOn=await sample('middle-on',20,true,1);
  assert.ok(middleOn.diagnostics.activeTriangles<middleOff.diagnostics.activeTriangles*.6);
  assert.ok(middleOn.diagnostics.renderTriangles<middleOff.diagnostics.renderTriangles);
  assert.ok(middleOn.diagnostics.calls<middleOff.diagnostics.calls);
  check('At 20m the middle asset reduces measured geometry and draw calls');

  const farOff=await sample('far-off',40,false,0);
  const farOn=await sample('far-on',40,true,2);
  assert.ok(farOn.diagnostics.activeTriangles<farOff.diagnostics.activeTriangles*.3);
  assert.ok(farOn.diagnostics.renderTriangles<farOff.diagnostics.renderTriangles);
  assert.ok(farOn.diagnostics.calls<farOff.diagnostics.calls);
  assert.equal(new Set(report.lodRequests).size,2);
  assert.equal(report.lodRequests.length,2,'Each reduced asset downloads once');
  check('At 40m the far asset reduces measured geometry and draw calls with one download per tier');

  await page.evaluate(()=>window.__z31Garage.setCameraDistance(7));
  await page.waitForFunction(()=>window.__z31Garage.diagnostics().level===0);
  assert.equal(await page.evaluate(()=>window.__z31Garage.diagnostics().activeTriangles),nearOff.diagnostics.highTriangles);
  check('Returning to 7m immediately restores full detail');
  await page.evaluate(()=>window.__z31Garage.setCameraDistance(40));
  await page.waitForFunction(()=>window.__z31Garage.diagnostics().level===2);
  await page.locator('#toggle-body').click();
  await page.waitForFunction(()=>{const d=window.__z31Garage.diagnostics();return !d.bodyVisible&&d.level===0;});
  await page.locator('#toggle-body').click();
  await page.waitForFunction(()=>{const d=window.__z31Garage.diagnostics();return d.bodyVisible&&d.level===2;});
  check('Body inspection uses the full cabin and returns to the appropriate distant tier');

  report.sourceSha256After=await sha(source);
  assert.equal(report.sourceSha256After,report.sourceSha256Before);
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.httpErrors,[]);assert.deepEqual(report.failedRequests,[]);
  check('The full source asset is unchanged and the garage has no page or request failures');
  report.comparison={middle:{triangleRatio:middleOn.diagnostics.renderTriangles/middleOff.diagnostics.renderTriangles,callRatio:middleOn.diagnostics.calls/middleOff.diagnostics.calls},
    far:{triangleRatio:farOn.diagnostics.renderTriangles/farOff.diagnostics.renderTriangles,callRatio:farOn.diagnostics.calls/farOff.diagnostics.calls}};
}catch(error){
  report.failure=error.stack;
  await page.screenshot({path:'evidence/car-lod-failure.png',timeout:5000}).catch(()=>{});
  throw error;
}finally{
  await fs.writeFile('evidence/car-lod-browser.json',JSON.stringify(report,null,2));
  await browser.close();
}
