import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const results=[];
try{
  for(const backend of ['WebGPU','WebGL2']){
    const page=await browser.newPage({viewport:{width:800,height:500}}),errors=[];
    page.on('pageerror',error=>{errors.push(error.message);console.log(error.message);});
    page.on('console',message=>{if(message.type()==='error'){errors.push(message.text());console.log(message.text());}});
    const url=new URL('/tests/spatial-effects-scene.html',process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5199/');
    if(backend==='WebGL2')url.searchParams.set('webgl','');
    await page.goto(url.href);await page.waitForFunction(()=>window.spatialScene,null,{timeout:60000});
    assert.equal(await page.evaluate(()=>window.spatialScene.backend),backend);
    const pixels=await page.evaluate(async()=>{
      const {sample,stereoSample,diagnostics}=window.spatialScene;
      const difference=(a,b)=>{let count=0,sum=0;for(let i=0;i<a.length;i++)if(i%4!==3){const d=Math.abs(a[i]-b[i]);sum+=d;if(d>.002)count++;}return{count,sum};};
      const finite=[],pairs={};
      const capture=async options=>{const pixels=await sample(options);finite.push(pixels.every(Number.isFinite));return pixels;};
      const mistOff=await capture({mistOn:false,unfoldOn:false}),mistOn=await capture({unfoldOn:false});
      pairs.mist=difference(mistOff,mistOn);
      const blockedOff=await capture({mistOn:false,unfoldOn:false,blocked:true}),blockedOn=await capture({unfoldOn:false,blocked:true});
      pairs.occlusion=difference(blockedOff,blockedOn);
      const architecture=await capture({mistOn:false,isolated:true,settle:180});
      const parallax=await capture({mistOn:false,isolated:true,cameraX:.22});
      pairs.parallax=difference(architecture,parallax);
      const litLeft=await capture({mistOn:false,isolated:true,emissive:false,lightSide:-1});
      const litRight=await capture({mistOn:false,isolated:true,emissive:false,lightSide:1});
      pairs.physicalLighting=difference(litLeft,litRight);
      const normal=diagnostics();
      await capture({low:true});const reduced=diagnostics();
      const zero=await capture({mistOn:false,unfoldOn:false,amount:0,settle:240});
      const baseline=await capture({mistOn:false,unfoldOn:false,amount:0});
      pairs.restored=difference(zero,baseline);
      const off=diagnostics();
      await sample({settle:180});
      const stereo=await stereoSample();finite.push(stereo.every(Number.isFinite));
      let eyeDifference=0;const eyeEnergy=[0,0],eyeLit=[0,0];
      for(let y=0;y<250;y++)for(let x=0;x<200;x++)for(let c=0;c<3;c++){
        const left=stereo[(y*400+x)*4+c],right=stereo[(y*400+x+200)*4+c];
        if(Math.abs(left-right)>.002)eyeDifference++;
        eyeEnergy[0]+=left;eyeEnergy[1]+=right;
        if(left>.03)eyeLit[0]++;if(right>.03)eyeLit[1]++;
      }
      return{...pairs,finite:finite.every(Boolean),eyeDifference,eyeEnergy,eyeLit,normal,reduced,off};
    });
    const result={backend,errors,...pixels};results.push(result);
    assert.equal(result.finite,true,'all PBR/scattering pixels must remain finite');
    assert.ok(result.mist.count>150,'local mist must change actual visible pixels');
    assert.equal(result.occlusion.sum,0,'opaque foreground must completely occlude light volumes');
    assert.ok(result.parallax.count>150,'isolated solid architecture must move between eye positions');
    assert.ok(result.physicalLighting.count>150,'non-emissive ribs must respond to real light direction');
    assert.equal(result.normal.sharedDmtClock,true);
    assert.ok(result.normal.geometry.every(g=>g.depth>.18&&g.normalCount>100),'ribs must have bevelled physical thickness');
    assert.ok(result.reduced.mist.visible<result.normal.mist.visible);
    assert.ok(result.reduced.unfolding.ribs<result.normal.unfolding.ribs);
    assert.equal(result.off.unfolding.ribs,0,'off must remove all animated geometry after easing');
    assert.equal(result.restored.sum,0);
    assert.ok(result.eyeDifference>50,'ArrayCamera must compile and render distinct eye images');
    assert.ok(result.eyeLit.every(count=>count>500),'both ArrayCamera eye images must contain lit scene geometry');
    assert.deepEqual(errors,[]);
    await page.screenshot({path:`evidence/spatial-effects-${backend.toLowerCase()}.png`});
    console.log(JSON.stringify(result));await page.close();
  }
}finally{
  await fs.writeFile('evidence/spatial-effects-tests.json',JSON.stringify(results,null,2));await browser.close();
}
