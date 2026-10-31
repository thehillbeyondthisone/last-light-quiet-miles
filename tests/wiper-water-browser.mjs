import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const results=[],base=process.env.WINDSHIELD_TEST_URL||'http://127.0.0.1:5199';
async function targetPixels(page){return page.evaluate(async()=>{
  const a=window.windshieldScene,rt=a.pipeline.windshieldPass.renderTarget;a.render();
  const data=await a.renderer.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);
  let finite=true,covered=0,maxAlpha=0;
  for(let i=0;i<data.length;i++){
    const value=data instanceof Uint16Array?a.THREE.DataUtils.fromHalfFloat(data[i]):data[i];
    finite&&=Number.isFinite(value);
    if(i%4===3){if(value>.005)covered++;maxAlpha=Math.max(maxAlpha,value);}
  }
  return{width:rt.width,height:rt.height,finite,covered,maxAlpha};
});}
try{
  for(const backend of ['webgpu','webgl']){
    const page=await browser.newPage({viewport:{width:960,height:600}}),errors=[];
    page.on('pageerror',error=>{errors.push(error.message);console.log(error.message);});
    page.on('console',message=>{if(message.type()==='error'){errors.push(message.text());console.log(message.text());}});
    const suffix=backend==='webgl'?'&webgl':'';
    await page.goto(`${base}/tests/windshield-scene.html?wipers${suffix}`);
    await page.waitForFunction(()=>window.windshieldScene?.diagnostics().frames>0,null,{timeout:120000});
    const before=await page.evaluate(()=>{const a=window.windshieldScene;a.advance(8);return a.diagnostics();});
    assert.equal(before.wiperMode,true);assert.equal(before.windshield.wiperWater.collected,0);
    // Advance only the real factory's physics. No bead scaling, trail stamping
    // or direct model edits are used to make the comparison visible.
    const midstroke=await page.evaluate(()=>{
      const a=window.windshieldScene;a.state.wipers=2;
      for(let i=0;i<120;i++){
        a.advance(1/60,{},false);
        if(a.windshield.model.angle>.3&&a.windshield.model.angle<.7&&a.diagnostics().windshield.wiperWater.collected>0)break;
      }
      a.render();return a.diagnostics();
    });
    const midPixels=await targetPixels(page);
    await page.screenshot({path:`evidence/wiper-water-${backend}-midstroke.png`});
    const turnaround=await page.evaluate(()=>{
      const a=window.windshieldScene,before=a.diagnostics().windshield.wiperWater.reversals;
      for(let i=0;i<160;i++){
        a.advance(1/60,{},false);
        if(a.diagnostics().windshield.wiperWater.reversals>before)break;
      }
      a.render();return a.diagnostics();
    });
    await page.screenshot({path:`evidence/wiper-water-${backend}-turnaround.png`});
    const after=await page.evaluate(()=>{const a=window.windshieldScene;a.advance(Math.max(0,12-a.diagnostics().simulatedTime));return a.diagnostics();});
    const pixels=await targetPixels(page),water=after.windshield.wiperWater;
    assert.equal(after.backend,backend==='webgpu'?'WebGPU':'WebGL2');
    assert.ok(after.secureContext&&pixels.finite&&midPixels.finite&&pixels.covered>10);
    assert.ok(water.collected>0&&water.reservoir>0&&water.beads>0&&water.reversals>0&&water.smearVolume>0);
    assert.ok(Math.abs(water.massError)<1e-15,'reservoir, smear, drainage and beads conserve transferred water');
    assert.ok(after.windshield.trails.smearCells>0&&after.windshield.beads.wiperBeads>0);
    assert.ok(turnaround.windshield.wiperWater.reversals>midstroke.windshield.wiperWater.reversals);
    assert.ok(after.wiperMode&&await page.evaluate(()=>window.windshieldScene.wipers.length===2));
    await page.goto(`${base}/tests/windshield-scene.html?wipers&dry${suffix}`);
    await page.waitForFunction(()=>window.windshieldScene?.diagnostics().frames>0,null,{timeout:120000});
    const dry=await page.evaluate(()=>{const a=window.windshieldScene;a.advance(6,{rain:false,wipers:2});return a.diagnostics();});
    const dryPixels=await targetPixels(page);
    assert.equal(dry.windshield.wiperWater.collected,0);assert.equal(dry.windshield.wiperWater.reservoir,0);
    assert.equal(dry.windshield.wiperWater.beads,0);assert.equal(dry.windshield.beads.wiperBeads,0);
    assert.equal(dryPixels.covered,0,'a dry blade cannot paint refractive water');assert.ok(dryPixels.finite);
    assert.deepEqual(errors,[]);
    const result={backend:after.backend,before,midstroke,turnaround,after,pixels,midPixels,dry,dryPixels,errors};
    results.push(result);console.log(JSON.stringify({backend:result.backend,water,trailCells:after.windshield.trails.smearCells,
      wiperBeads:after.windshield.beads.wiperBeads,pixels,dryPixels,errors}));await page.close();
  }
}finally{
  await fs.writeFile('evidence/wiper-water-browser-tests.json',JSON.stringify(results,null,2));await browser.close();
}
