import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}}),result={errors:[]};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
try{
  await page.goto(`${process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/'}?scene=journey&debug=1`);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  await page.locator('#hide-ui').click();
  result.running=await page.evaluate(async()=>{
    const a=window.__nightDrive,w=a.cockpit.windshield,T=window.THREE;
    a.renderer.setAnimationLoop(null);
    const s={...a.state,rain:true,weatherIntensity:1,wipers:0,speed:0,fog:0};
    // Advance the real bounded simulation, without enlarging test beads or
    // inventing trails. Keep scenery still so the optical comparison is local.
    for(let i=0;i<300;i++)w.update(s,1/30);
    a.pipeline.syncCameras(a.camera);
    const read=async()=>{a.pipeline.post.render();const rt=a.pipeline.windshieldPass.renderTarget;
      const data=await a.renderer.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);
      return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);};
    const strength=w.refractionStrength.value;w.refractionStrength.value=0;const straight=await read();
    w.refractionStrength.value=strength;const bent=await read();
    let covered=0,changed=0;
    for(let i=0;i<bent.length;i+=4){if(bent[i+3]>.01){covered++;if(Math.abs(bent[i]-straight[i])+Math.abs(bent[i+1]-straight[i+1])+Math.abs(bent[i+2]-straight[i+2])>.002)changed++;}}
    return{...w.diagnostics(),coveredPixels:covered,refractedPixels:changed,finite:bent.every(Number.isFinite)};
  });
  await page.screenshot({path:'evidence/windshield-running-drive.png'});
  assert.ok(result.running.refractionPass&&result.running.finite);
  assert.ok(result.running.trails.depositedSegments>100&&result.running.trails.activeCells>100);
  assert.ok(result.running.coveredPixels>100&&result.running.refractedPixels>10,'normal-size beads and trails must bend the live road scene');
  result.wiped=await page.evaluate(()=>{
    const a=window.__nightDrive,w=a.cockpit.windshield;
    for(let i=0;i<120;i++)w.update({...a.state,rain:false,wipers:2,speed:0,fog:0},1/30);
    a.pipeline.post.render();return w.diagnostics();
  });
  assert.ok(result.wiped.trails.wipedCells>0&&result.wiped.wipedCells>0);
  assert.ok(result.wiped.wiperWater.collected>0&&result.wiped.wiperWater.reversals>0);
  assert.ok(result.wiped.wiperWater.beads>0&&result.wiped.beads.wiperBeads>0);
  assert.ok(result.wiped.trails.smearCells>0&&result.wiped.wiperWater.smearVolume>0);
  assert.ok(Math.abs(result.wiped.wiperWater.massError)<1e-11,'blade water is transferred or drained, not manufactured');
  await page.screenshot({path:'evidence/windshield-wiped-drive.png'});
  await page.evaluate(()=>{const a=window.__nightDrive;a.cockpit.setQuality(true);a.pipeline.post.render();});
  result.low=await page.evaluate(async()=>{const a=window.__nightDrive,rt=a.pipeline.windshieldPass.renderTarget;
    const data=await a.renderer.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);
    return{alphaPixels:Array.from(data).filter((v,i)=>i%4===3&&v!==0).length};});
  assert.equal(result.low.alphaPixels,0,'low effects must hide both refractive beads and trails');
  assert.deepEqual(result.errors,[]);console.log(JSON.stringify(result));
}finally{await fs.writeFile('evidence/windshield-drive-tests.json',JSON.stringify(result,null,2));await browser.close();}
