import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const results=[];
try{
  for(const backend of ['WebGPU','WebGL2']){
    const page=await browser.newPage({viewport:{width:800,height:500}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const url=new URL('/tests/spectral-ribbon-scene.html',process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5209/');
    if(backend==='WebGL2')url.searchParams.set('webgl','');
    await page.goto(url.href);await page.waitForFunction(()=>window.ribbonScene?.ready,null,{timeout:60000});
    const result=await page.evaluate(async()=>{
      const {sample,stereoSample,ribbon}=window.ribbonScene;
      const diff=(a,b)=>a.reduce((sum,v,i)=>sum+(i%4===3?0:Math.abs(v-b[i])),0);
      const off=await sample({enabled:false}),ordinary=await sample({amount:0}),vision=await sample();
      const normal=ribbon.diagnostics(),head=await sample({cameraX:.3}),motion=await sample({time:15});
      const frozenA=await sample(),frozenB=await sample();
      const blocked=await sample({blocked:true}),blockedOff=await sample({blocked:true,enabled:false});
      const quiet=await sample({muted:true,amount:0,advance:600});
      const reduced=await sample({low:true,advance:90}),low=ribbon.diagnostics();
      const stereo=await stereoSample();
      return {visible:diff(off,ordinary),vision:diff(ordinary,vision),parallax:diff(vision,head),motion:diff(vision,motion),
        frozen:diff(frozenA,frozenB),occlusion:diff(blocked,blockedOff),silence:diff(off,quiet),
        finite:[vision,head,motion,reduced,stereo].every(p=>p.every(Number.isFinite)),normal,low};
    });
    results.push({backend,...result,errors});console.log(JSON.stringify(results.at(-1)));
    assert.deepEqual(errors,[]);assert.equal(result.finite,true);
    for(const key of ['visible','vision','parallax','motion'])assert.ok(result[key]>100,`${backend}: ${key} must change visible pixels`);
    assert.equal(result.frozen,0);assert.equal(result.occlusion,0);assert.equal(result.silence,0);
    assert.ok(result.low.triangles<result.normal.triangles);assert.equal(result.normal.extraPostPasses,0);
    await page.evaluate(()=>window.ribbonScene.sample());
    await page.screenshot({path:`evidence/spectral-ribbon-${backend.toLowerCase()}.png`});await page.close();
  }
}finally{await fs.writeFile('evidence/spectral-ribbon-tests.json',JSON.stringify(results,null,2));await browser.close();}
