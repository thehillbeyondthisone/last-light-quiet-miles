import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
url.searchParams.set('scene','journey');url.searchParams.set('quest','1');url.searchParams.set('xrtest','1');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:800}});
const result={checks:[],errors:[],failedRequests:[],note:'Desktop stereo emulation verifies behavior, not headset performance.'};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)result.failedRequests.push(response.url());});
try{
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  result.desktop=await page.evaluate(()=>window.__nightDrive.diagnostics());
  assert.equal(result.desktop.quest.optimized,true);
  assert.equal(result.desktop.post.active,false);
  assert.equal(result.desktop.atmosphere.useDedicatedPass,false);
  const {atmosphere,state}=result.desktop;
  assert.equal(atmosphere.rain.capacity,1200);
  assert.ok(state.weatherIntensity>0);
  assert.equal(atmosphere.dropCount,Math.round(atmosphere.rain.capacity*state.weatherIntensity));
  assert.equal(result.desktop.windshield.beadCount,192);
  assert.equal(result.desktop.windshield.refractionPass,false);
  assert.deepEqual(result.desktop.milkdrop.resolution,[192,108]);
  assert.equal(result.desktop.settings.milkdrop,true);
  assert.equal(await page.locator('#quality option:checked').textContent(),'Quest optimized');
  result.checks.push('Quest budget selects the complete scene, direct rain and reflective windshield water');

  await page.locator('#enter-vr').click();
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>24,null,{timeout:60000});
  result.stereo=await page.evaluate(()=>window.__nightDrive.diagnostics());
  assert.equal(result.stereo.xr.views,2);
  assert.deepEqual(result.stereo.xr.worldScale,[1,1,1]);
  assert.equal(result.stereo.quest.framebufferScale,.7);
  assert.equal(result.stereo.quest.foveation,1);
  assert.equal(result.stereo.atmosphere.reflectionResolutionScale,.25);
  assert.ok(result.stereo.atmosphere.reflectionUpdates.every(count=>count>0));
  assert.equal(result.stereo.atmosphere.rain.capacity,1200);
  assert.ok(result.stereo.atmosphere.heightUpdates>0);
  result.checks.push('two eyes, meter scale, height collision and both planar reflections remain active');

  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>64&&window.__nightDrive.asyncCompile.pending===0,null,{timeout:90000});
  const cache=await page.evaluate(()=>window.__nightDrive.renderer.__z31CameraPipelineCache.diagnostics());
  assert.equal(cache.enabled,true);assert.ok(cache.layouts.includes('stereo-2-dual'));
  const first=await page.evaluate(()=>{
    const a=window.__nightDrive,b=a.renderer.backend,original=b.createRenderPipeline;
    window.__questShaderLinks=0;window.__questRestoreLink=()=>b.createRenderPipeline=original;
    b.createRenderPipeline=function(...args){window.__questShaderLinks++;return original.apply(this,args);};
    return a.xr.diagnostics().frames;
  });
  await page.waitForFunction(first=>window.__nightDrive.xr.diagnostics().frames>=first+40,first,{timeout:60000});
  const links=await page.evaluate(()=>{window.__questRestoreLink();return window.__questShaderLinks;});
  assert.equal(links,0,'alternating mirrors, reflection eyes and stereo must reuse warmed shader programs');
  result.cameraPipelineCache={...cache,steadyFrames:40,shaderLinks:links};
  result.checks.push('40 warmed stereo frames with mirror/reflection updates create zero shader programs');

  await page.evaluate(()=>{const a=window.__nightDrive;a.settings.set('dmtEvolution','hold');a.settings.set('dmtMode',true);});
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().skyRibbons.dmtAmount>.3,null,{timeout:15000});
  result.vision=await page.evaluate(()=>window.__nightDrive.diagnostics());
  assert.equal(result.vision.skyRibbons.canopy,true);
  assert.equal(result.vision.skyRibbons.dmtFineDetail,false);
  assert.ok(result.vision.echoCity.dmtAmount>.3);
  assert.equal(result.vision.atmosphere.heightResolution,256);
  const collision=await page.evaluate(async()=>{
    const a=window.__nightDrive,snapshot=await a.atmosphere.readRainSnapshot();
    return {finite:snapshot.positions.every(Number.isFinite),floors:snapshot.floorY.filter(y=>Math.abs(y)>.001).length,
      enabled:a.atmosphere.rain.params.enabled,count:snapshot.positions.length/3};
  });
  assert.equal(collision.enabled,true);assert.equal(collision.finite,true);assert.equal(collision.count,1200);
  assert.ok(collision.floors>0,'height map contains geometry');
  result.collision=collision;
  result.checks.push('DMT canopy and surfaces evolve while GPU rain samples a populated height map');
  await page.screenshot({path:'evidence/quest-full-stereo.png'});
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  await page.waitForFunction(()=>!window.__nightDrive.renderer.xr.isPresenting);
  assert.equal(await page.evaluate(()=>window.__nightDrive.state.gear),'P');
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
  result.checks.push('VR exit parks the car; no browser errors or failed requests');
}catch(error){result.error=error.stack;throw error;}
finally{await fs.writeFile('evidence/quest-full-browser.json',JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify({checks:result.checks,errors:result.errors,error:result.error},null,2));}
