import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const results=[];
try{
  for(const backend of ['WebGPU','WebGL2']){
    const page=await browser.newPage({viewport:{width:800,height:500}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const url=new URL('/tests/spatial-effects-scene.html',process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5209/');
    if(backend==='WebGL2')url.searchParams.set('webgl','');
    await page.goto(url.href);await page.waitForFunction(()=>window.spatialScene?.ready,null,{timeout:60000});
    const result=await page.evaluate(async()=>{
      const {sample,mist}=window.spatialScene;
      const diff=(a,b)=>a.reduce((sum,v,i)=>sum+(i%4===3?0:Math.abs(v-b[i])),0);
      const options={air:true,unfoldOn:false,amount:1,airOnly:true};
      const off=await sample({...options,amount:0}),on=await sample(options);
      const normal=mist.diagnostics();
      const motion=await sample({...options,time:12});
      const parallax=await sample({...options,cameraX:.25});
      const freezeA=await sample(options),freezeB=await sample(options);
      const restored=await sample({...options,amount:0,time:19});
      const unbent=await sample({...options,bendOff:true});
      // Isolate tubes so ordinary mist cannot satisfy their visibility test.
      mist.shafts.visible=mist.pockets.visible=false;
      const tubes=await sample(options),tubeHead=await sample({...options,cameraX:.25});
      mist.shafts.visible=mist.pockets.visible=true;
      const wake=await sample({...options,routeZ:16});
      await sample({...options,low:true});const reduced=mist.diagnostics();
      const blocked=await sample({...options,blocked:true}),blockedOff=await sample({...options,blocked:true,mistOn:false});
      await sample(options);
      const stereo=await window.spatialScene.stereoSample();
      const stereoAir=mist.diagnostics().dmtAmount>0;
      return {pattern:diff(off,on),motion:diff(on,motion),parallax:diff(on,parallax),
        tubes:tubes.reduce((sum,v,i)=>sum+(i%4===3?0:v),0),tubeParallax:diff(tubes,tubeHead),
        wake:diff(on,wake),bend:diff(on,unbent),frozen:diff(freezeA,freezeB),restored:diff(off,restored),
        occlusion:diff(blocked,blockedOff),finite:[on,motion,parallax,tubes,wake,stereo].every(a=>a.every(Number.isFinite)),stereoAir,normal,reduced};
    });
    results.push({backend,errors,...result});
    assert.equal(result.finite,true);assert.deepEqual(errors,[]);
    assert.equal(result.stereoAir,true);
    for(const key of ['pattern','motion','parallax','tubeParallax','wake','bend'])assert.ok(result[key]>.2,`${backend}: ${key} must change visible pixels`);
    assert.equal(result.frozen,0);assert.equal(result.restored,0);assert.equal(result.occlusion,0);
    assert.ok(result.normal.filaments>result.reduced.filaments);
    assert.equal(result.normal.extraPasses,0);assert.equal(result.normal.extraRenderTargets,0);
    await page.screenshot({path:`evidence/living-air-${backend.toLowerCase()}.png`});
    console.log(JSON.stringify({backend,...result,errors}));await page.close();
  }
}finally{
  await fs.writeFile('evidence/living-air-tests.json',JSON.stringify(results,null,2));await browser.close();
}
