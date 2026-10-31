// Render the actual seated camera with the cockpit intact. The older Echo City
// test deliberately used an exterior view to isolate reflection timing.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const base=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const result={checks:[],samples:[],errors:[],failedRequests:[]};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)result.failedRequests.push({status:response.status(),url:response.url()});});
const diagnostics=()=>page.evaluate(()=>window.__nightDrive.diagnostics());
const check=name=>{result.checks.push(name);console.log(name);};

try{
  await fs.mkdir('evidence',{recursive:true});
  await page.goto(`${base}?debug=1`);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  const seat=await page.evaluate(()=>{const a=window.__nightDrive;return{camera:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray(),rig:a.rig.matrix.toArray()};});
  await page.locator('#echo-send').click();
  await page.locator('[data-action="ignition"]').click();
  await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>{const d=window.__nightDrive.diagnostics();return d.audio.vibe.playing&&d.musicReactor.spectrumSource==='fft'&&d.musicReactor.gate>.9&&d.milkdrop.active;},null,{timeout:60000});
  for(let i=0;i<16;i++){
    await page.waitForTimeout(150);
    const d=await diagnostics();result.samples.push({music:d.musicReactor,echo:d.echoCity,milkdrop:d.milkdrop});
  }
  assert.ok(result.samples.some(s=>Math.max(...s.music.spectrum)-Math.min(...s.music.spectrum)>.1));
  assert.ok(result.samples.some(s=>s.music.spectrum.some((v,i)=>Math.abs(v-result.samples[0].music.spectrum[i])>.03)));
  result.visualizerOutput=await page.evaluate(()=>{
    const m=window.__nightDrive.milkdrop;
    // Read immediately after a genuine preset render; the browser may clear an
    // offscreen canvas's default framebuffer after yielding to another task.
    m.visualizer.render();
    const gl=m.canvas.getContext('webgl2'),pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
    const framebuffer=gl.getParameter(gl.FRAMEBUFFER_BINDING);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    let lit=0,max=0;for(let i=0;i<pixels.length;i++){if(i%4===3)continue;max=Math.max(max,pixels[i]);if(pixels[i]>12)lit++;}
    return{lit,max,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,textureVersion:m.texture.version,...m.diagnostics()};
  });
  assert.equal(result.visualizerOutput.status,'ready');
  assert.match(result.visualizerOutput.engine,/Butterchurn/);
  assert.ok(result.visualizerOutput.frames>5&&result.visualizerOutput.textureVersion>5);
  assert.ok(result.visualizerOutput.lit>500,'real MilkDrop preset output must contain visible colour, not a blank panel');
  check('actual cassette audio supplies changing real FFT channels to Echo City and MilkDrop');

  await page.locator('#drive').click();
  await page.waitForFunction(()=>{const s=window.__nightDrive.state;return s.speed>20&&s.travel>8;},null,{timeout:30000});
  result.drive=await diagnostics();
  assert.equal(result.drive.state.cruise,true);
  await page.locator('#hide-ui').click();
  await page.screenshot({path:'evidence/echo-driving-milkdrop.png'});
  await page.locator('#hide-ui').click();

  result.pixels=await page.evaluate(async()=>{
    const a=window.__nightDrive,T=window.THREE,r=a.renderer,e=a.echoCity,m=a.milkdrop,scene=a.rig.parent;
    const loop=r.getAnimationLoop(),saved={...a.state},wasMilkdrop=m.group.visible,enabled=e.timeline.enabled;
    r.setAnimationLoop(null);
    const target=new T.RenderTarget(288,180,{type:T.HalfFloatType});
    const read=async rt=>{
      const data=await r.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);
      return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);
    };
    const difference=(x,y)=>{let sum=0,max=0,count=0;for(let i=0;i<x.length;i++){if(i%4===3)continue;const d=Math.abs(x[i]-y[i]);sum+=d;max=Math.max(max,d);if(d>.005)count++;}return{sum,max,count};};
    const draw=async()=>{scene.updateMatrixWorld(true);r.setRenderTarget(target);r.render(scene,a.camera);r.setRenderTarget(null);return read(target);};
    const levels={...a.musicReactor.levels,spectrum:Float32Array.from(a.musicReactor.levels.spectrum),peaks:Float32Array.from(a.musicReactor.levels.peaks)};
    try{
      // Advance a real route pose at 55 km/h while preserving the driver's eye.
      // Music values are captured from the playing cassette, not generated beats.
      a.state.speed=55;e.setEnabled(false);e.update(a.state,0,{},false,levels);e.setEnabled(true);e.trigger(a.state);
      for(let i=0;i<24;i++){
        a.state.x-=Math.sin(a.state.heading)*55/3.6*.1;
        a.state.z-=Math.cos(a.state.heading)*55/3.6*.1;
        a.road.update(a.state,.1);
        e.update(a.state,.1,{playing:false},false,levels);
      }
      const echoOn=await draw();e.setEnabled(false);e.update(a.state,0,{},false,levels);const echoOff=await draw();
      const echoAt55=difference(echoOff,echoOn);
      m.group.visible=false;const milkdropOff=await draw();m.group.visible=true;const milkdropOn=await draw();
      const milkdropInSeat=difference(milkdropOff,milkdropOn);
      // Read the real top-down collision texture. Neither MilkDrop's panel nor
      // its display housing should create a surface for falling rain.
      const height=async visible=>{
        m.group.visible=visible;
        for(let i=0;i<3;i++)a.atmosphere.update(a.state,0);
        return read(a.atmosphere.height.renderTarget);
      };
      const heightOn=await height(true),heightOff=await height(false);
      return{echoAt55,milkdropInSeat,heightContamination:difference(heightOff,heightOn),cockpitVisible:a.cockpit.car.visible,seat:a.camera.position.toArray(),travelledAt55:55/3.6*2.4};
    }finally{
      Object.assign(a.state,saved);a.road.update(a.state,0);e.setEnabled(enabled);e.update(a.state,0,{},false,levels);m.group.visible=wasMilkdrop;
      r.setRenderTarget(null);target.dispose();r.setAnimationLoop(loop);
    }
  });
  console.log(JSON.stringify({pixels:result.pixels}));
  assert.equal(result.pixels.cockpitVisible,true);
  assert.ok(result.pixels.echoAt55.count>40,'Echo City must visibly affect the real seated view after driving 36 m at 55 km/h');
  assert.ok(result.pixels.milkdropInSeat.count>30,'MilkDrop display must actually occupy visible pixels from the driver seat');
  assert.equal(result.pixels.heightContamination.max,0,'MilkDrop display and housing must be excluded from the rain collision height texture');
  check('GPU pixels show Echo City at 55 km/h and MilkDrop from the unchanged seated view; rain height texture is unaffected');

  await page.keyboard.press('Space');
  await page.evaluate(()=>window.__nightDrive.settings.set('milkdrop',false));
  await page.waitForFunction(()=>!window.__nightDrive.milkdrop.diagnostics().active);
  await page.evaluate(()=>window.__nightDrive.settings.set('milkdrop',true));
  await page.waitForFunction(()=>window.__nightDrive.milkdrop.diagnostics().active);
  await page.locator('#quality').selectOption('low');
  await page.waitForFunction(()=>window.__nightDrive.milkdrop.diagnostics().low);
  assert.equal((await diagnostics()).atmosphere.reflectionActive,false);
  await page.locator('#quality').selectOption('balanced');
  await page.locator('#mute').click();
  await page.waitForFunction(()=>{const d=window.__nightDrive.diagnostics();return d.musicReactor.gate===0&&!d.milkdrop.active;});
  assert.deepEqual(await page.evaluate(()=>{const a=window.__nightDrive;return{camera:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray(),rig:a.rig.matrix.toArray()};}),seat);
  check('MilkDrop supports its saved switch, reduced quality and mute; audio visuals never move the tracked viewpoint');
  result.final=await diagnostics();
  assert.equal(result.final.atmosphere.useDedicatedPass,false);
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
}catch(error){
  result.error=error.stack;result.final=await diagnostics().catch(()=>null);
  await page.screenshot({path:'evidence/echo-driving-failure.png'}).catch(()=>{});
  throw error;
}finally{
  await fs.writeFile('evidence/echo-drive-tests.json',JSON.stringify(result,null,2));
  await browser.close();
  console.log(JSON.stringify({checks:result.checks,pixels:result.pixels,errors:result.errors,failedRequests:result.failedRequests,error:result.error},null,2));
}
