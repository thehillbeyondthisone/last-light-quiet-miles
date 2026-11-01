import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const results=[];
try{
  for(const backend of ['WebGPU','WebGL2']){
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
    const url=new URL('/tests/dmt-continuity.html',process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5199/');
    if(backend==='WebGL2')url.searchParams.set('webgl','');
    await page.goto(url.href);await page.waitForFunction(()=>window.dmtContinuity,null,{timeout:60000});
    assert.equal(await page.evaluate(()=>window.dmtContinuity.backend),backend);
    const result={backend,...await page.evaluate(()=>window.dmtContinuity.sample())};
    for(const sample of result.sky){
      assert.equal(sample.finite,true);assert.ok(sample.max<.015,`${backend}: angular wrap stays continuous at passage ${sample.organic}: ${sample.max}`);
    }
    for(const sample of result.surfaces)for(const channel of ['relief','pigment']){
      assert.equal(sample[channel].finite,true);
      assert.ok(sample[channel].max<.015,`${backend}: ${channel} stays continuous at cell ${sample.edge}, morph ${sample.morph}: ${sample[channel].max}`);
    }
    assert.deepEqual(errors,[]);results.push(result);console.log(JSON.stringify(result));await page.close();
  }
}finally{await fs.writeFile('evidence/dmt-continuity-tests.json',JSON.stringify(results,null,2));await browser.close();}
