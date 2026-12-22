import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const results=[];
try{
  for(const backend of ['webgpu','webgl']){
    const page=await browser.newPage({viewport:{width:960,height:600}}),errors=[];
    page.on('pageerror',error=>{errors.push(error.message);console.log(error.message);});
    page.on('console',message=>{if(message.type()==='error'){errors.push(message.text());console.log(message.text());}});
    const base=process.env.WINDSHIELD_TEST_URL||'http://127.0.0.1:5199';
    await page.goto(`${base}/tests/windshield-scene.html${backend==='webgl'?'?webgl':''}`);
    await page.waitForFunction(()=>window.windshieldScene?.diagnostics().frames>0,null,{timeout:120000});
    const result=await page.evaluate(async()=>{
      const a=window.windshieldScene,T=a.THREE,rt=a.pipeline.windshieldPass.renderTarget;
      const read=async()=>{
        a.render();const data=await a.renderer.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);
        return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);
      };
      a.windshield.refractionStrength.value=0;const flat=await read();
      a.windshield.refractionStrength.value=.018;const refracted=await read();
      a.windshield.prism.value=.85;const split=await read();
      a.windshield.prism.value=0;const restored=await read();
      let dispersedPixels=0,changedAlpha=0,residual=0;
      for(let i=0;i<split.length;i+=4){
        if(Math.abs(split[i]-refracted[i])+Math.abs(split[i+2]-refracted[i+2])>.01)dispersedPixels++;
        if(split[i+3]!==refracted[i+3])changedAlpha++;
        for(let j=i;j<i+3;j++)residual=Math.max(residual,Math.abs(restored[j]-refracted[j]));
      }
      let covered=0,changed=0,change=0,finite=true;
      for(let i=0;i<flat.length;i+=4){
        finite&&=Number.isFinite(refracted[i])&&Number.isFinite(refracted[i+1])&&Number.isFinite(refracted[i+2])&&Number.isFinite(refracted[i+3]);
        if(refracted[i+3]>.01){covered++;const delta=Math.abs(refracted[i]-flat[i])+Math.abs(refracted[i+1]-flat[i+1])+Math.abs(refracted[i+2]-flat[i+2]);change+=delta;if(delta>.01)changed++;}
      }
      a.colour.value.setRGB(.72,.10,.06);a.phase.value=.35;const changedBackground=await read();
      let responsePixels=0,response=0;
      for(let i=0;i<refracted.length;i+=4){if(refracted[i+3]>.01){const delta=Math.abs(changedBackground[i]-refracted[i])+Math.abs(changedBackground[i+1]-refracted[i+1])+Math.abs(changedBackground[i+2]-refracted[i+2]);response+=delta;if(delta>.02)responsePixels++;}}
      a.cover.visible=true;const occluded=await read();let occludedCoverage=0;
      for(let i=3;i<occluded.length;i+=4)if(occluded[i]>.01)occludedCoverage++;
      a.cover.visible=false;a.render();
      return{...a.diagnostics(),width:rt.width,height:rt.height,finite,coveragePixels:covered,distortedPixels:changed,dispersedPixels,changedAlpha,residual,
        meanRefractionDifference:change/Math.max(1,covered),currentBackgroundResponsePixels:responsePixels,
        meanCurrentBackgroundResponse:response/Math.max(1,covered),occludedCoveragePixels:occludedCoverage};
    });
    result.errors=errors;results.push(result);console.log(JSON.stringify(result));
    assert.equal(result.backend,backend==='webgpu'?'WebGPU':'WebGL2');
    assert.ok(result.secureContext&&result.finite);
    assert.ok(result.dispersedPixels>100,'prismatic glints must change the rendered water');
    assert.equal(result.changedAlpha,0);assert.equal(result.residual,0);
    assert.equal(result.width,720);assert.equal(result.height,450);
    assert.ok(result.coveragePixels>100&&result.distortedPixels>100&&result.meanRefractionDifference>.01,'water must visibly distort the current checker background');
    assert.ok(result.currentBackgroundResponsePixels>100&&result.meanCurrentBackgroundResponse>.02,'water must respond to a changed scene in the current frame');
    assert.ok(result.occludedCoveragePixels<result.coveragePixels*.01,'opaque foreground must hide the glass water');
    assert.ok(result.windshield.trails.activeCells>100,'actual running water history must be represented');
    assert.deepEqual(errors,[]);
    await page.screenshot({path:`evidence/windshield-refraction-${backend}.png`});await page.close();
  }
}finally{
  await fs.writeFile('evidence/windshield-refraction-tests.json',JSON.stringify(results,null,2));await browser.close();
}
