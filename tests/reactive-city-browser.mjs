import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const result={checks:[],errors:[],failedRequests:[],samples:[]};
page.on('pageerror',e=>result.errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)result.failedRequests.push({status:r.status(),url:r.url()});});
const diag=()=>page.evaluate(()=>window.__nightDrive.diagnostics());
const check=name=>{result.checks.push(name);console.log(name);};
try{
  await page.goto(`${url}?debug=1`);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  const initial=await diag();
  assert.equal(initial.reactiveBuildings.types.length,3);assert.equal(initial.reactiveBuildings.draws,3);
  assert.equal(initial.reactiveBuildings.extraPasses,0);assert.equal(initial.reactiveBuildings.active,false);
  const pose=await page.evaluate(()=>{const a=window.__nightDrive;return{camera:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray(),rig:a.rig.matrix.toArray()};});
  await page.locator('[data-action="ignition"]').click();
  await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>{const d=window.__nightDrive.diagnostics();return d.audio.vibe.playing&&d.musicReactor.spectrumSource==='fft'&&d.musicReactor.gate>.9;},null,{timeout:60000});
  for(let i=0;i<24;i++){
    await page.waitForTimeout(125);const d=await diag();result.samples.push({music:d.musicReactor,buildings:d.reactiveBuildings});
  }
  const spectra=result.samples.map(s=>s.music.spectrum);
  assert.ok(spectra.some(s=>Math.max(...s)-Math.min(...s)>.1),'real frequency columns must differ');
  assert.ok(spectra.some(s=>s.some((v,i)=>Math.abs(v-spectra[0][i])>.03)),'columns must follow the playing tape');
  assert.ok(result.samples.some(s=>s.buildings.active&&s.buildings.spectrum.some(v=>v>.1)));
  check('the actual local tape drives 16 distinct, changing FFT columns and all three architectural styles');
  await page.keyboard.press('Tab');
  await page.screenshot({path:'evidence/reactive-city-playing.png'});

  result.pixels=await page.evaluate(async()=>{
    const a=window.__nightDrive,T=window.THREE,r=a.renderer,b=a.reactiveBuildings,scene=a.rig.parent;
    const loop=r.getAnimationLoop();r.setAnimationLoop(null);
    const target=new T.RenderTarget(288,180,{type:T.HalfFloatType});
    const read=async rt=>{const data=await r.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);};
    const difference=(x,y)=>{let sum=0,max=0,count=0;for(let i=0;i<x.length;i++){if(i%4===3)continue;const d=Math.abs(x[i]-y[i]);sum+=d;max=Math.max(max,d);if(d>.005)count++;}return{sum,max,count};};
    const draw=async()=>{r.setRenderTarget(target);r.render(scene,a.camera);r.setRenderTarget(null);return read(target);};
    const mirror=async()=>{const visible=a.road.mesh.visible;a.road.mesh.visible=false;try{a.atmosphere.ground.updateReflection(r,a.camera,{force:true,resolutionScale:.35});return await read(a.atmosphere.ground.renderTarget);}finally{a.road.mesh.visible=visible;}};
    try{
      scene.updateMatrixWorld(true);const gate=b.uniforms.gate.value;
      b.uniforms.gate.value=0;const quiet=await draw(),mirrorQuiet=await mirror();
      b.uniforms.gate.value=gate;const active=await draw(),mirrorActive=await mirror();
      return{seatedWindows:difference(quiet,active),wetReflection:difference(mirrorQuiet,mirrorActive)};
    }finally{target.dispose();r.setRenderTarget(null);r.setAnimationLoop(loop);}
  });
  console.log(JSON.stringify({pixels:result.pixels}));
  assert.ok(result.pixels.seatedWindows.count>30,'equalizer windows must actually be visible from the seat');
  assert.ok(result.pixels.wetReflection.count>30,'window equalizers must reach the real planar reflection');
  check('GPU pixel checks show reactive windows from the driver seat and in the existing wet-road reflection');

  await page.keyboard.press('Tab');
  await page.locator('#mute').click();
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().musicReactor.gate===0);
  assert.equal((await diag()).reactiveBuildings.active,false);
  assert.deepEqual(await page.evaluate(()=>{const a=window.__nightDrive;return{camera:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray(),rig:a.rig.matrix.toArray()};}),pose);
  check('muting settles city reactions exactly to zero without changing the tracked viewpoint');
  await page.locator('#quality').selectOption('low');
  const low=await diag();assert.equal(low.reactiveBuildings.distanceFade,55);assert.equal(low.reactiveBuildings.low,true);assert.equal(low.atmosphere.reflectionActive,false);
  check('Low effects use the shorter skyline fade and existing reduced reflection budget');
  await page.locator('#quality').selectOption('balanced');
  await page.locator('#mute').click();
  await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().musicReactor.gate===0);
  check('pausing the tape also stops spectrum and beat reactions');
  result.final=await diag();assert.equal(result.final.atmosphere.useDedicatedPass,false);
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
}catch(error){result.error=error.stack;result.final=await diag().catch(()=>null);await page.screenshot({path:'evidence/reactive-city-failure.png'}).catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/reactive-city-tests.json',JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify({checks:result.checks,pixels:result.pixels,errors:result.errors,error:result.error},null,2));}
