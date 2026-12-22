import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const report=[];
try{
  for(const backend of ['WebGPU','WebGL2']){
    const page=await browser.newPage({reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const url=new URL('/tests/cabin-breathing-scene.html',process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
    if(backend==='WebGL2')url.searchParams.set('webgl','');
    await page.goto(url.href);await page.waitForFunction(()=>window.cabinBreathingProbe,null,{timeout:60000});
    const result=await page.evaluate(async()=>{
      const {THREE:T,renderer,scene,camera,effect}=window.cabinBreathingProbe;
      const target=new T.RenderTarget(240,160,{type:T.UnsignedByteType});
      async function sample(amount,clock){effect.uniforms.warp.value=effect.uniforms.color.value=amount;effect.uniforms.clock.value=clock;
        renderer.setRenderTarget(target);renderer.render(scene,camera);
        const p=await renderer.readRenderTargetPixelsAsync(target,0,0,240,160);renderer.setRenderTarget(null);return p;}
      const delta=(a,b)=>{let changed=0,total=0;for(let i=0;i<a.length;i+=4){const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);if(d>8)changed++;total+=d;}return{changed,total};};
      const quiet=await sample(0,1),again=await sample(0,8),alive=await sample(1,1),breath=await sample(1,8),vivid=await sample(1.5,1),max=await sample(2,1);
      effect.setQuality(true);effect.update(0);const low=effect.diagnostics();
      const coarse=await sample(1,3);effect.dispose();const restored=await sample(0,1);
      const {createCabinDisplays,cabinScreen}=await import('/src/z31/cabinDisplays.js');
      const {createZ31Instruments}=await import('/src/z31/z31Instruments.js');
      const {createState}=await import('/src/z31/state.js');
      const displays=createCabinDisplays(),cluster=createZ31Instruments();
      cluster.draw({...createState(),ignition:true,speed:25,rpm:2400},3);
      const screen=new T.Mesh(new T.PlaneGeometry(2.4,1),cabinScreen(cluster.texture,displays));
      scene.clear();scene.add(screen);camera.position.set(0,0,2.1);camera.lookAt(0,0,0);
      const still=await sample(0,0);
      displays.warp.value=2;
      const bent=await sample(0,0);
      displays.clock.value=2;
      const moved=await sample(0,0);
      displays.warp.value=0;
      screen.material.dispose();screen.material=cabinScreen(cluster.texture);
      const stock=await sample(0,0);
      const display={warp:delta(still,bent),motion:delta(bent,moved),restored:delta(still,stock)};
      target.dispose();return{backend:renderer.backend.isWebGLBackend?'WebGL2':'WebGPU',display,quiet:delta(quiet,again),bloom:delta(quiet,alive),vivid:delta(alive,vivid),max:delta(vivid,max),motion:delta(alive,breath),coarse:delta(quiet,coarse),restored:delta(quiet,restored),low};
    });
    assert.equal(result.backend,backend);assert.deepEqual(errors,[]);assert.equal(result.quiet.total,0);
    assert.ok(result.bloom.changed>100);assert.ok(result.motion.changed>100);assert.ok(result.coarse.changed>100);
    assert.ok(result.vivid.changed>100 && result.max.changed>100);assert.equal(result.low.relief,0);assert.equal(result.low.reducedMotion,true);
    assert.ok(result.restored.total<200,'quiet converted surface matches original material');
    assert.ok(result.display.warp.changed>100&&result.display.motion.changed>100,'instrument pixels bend and move');
    assert.equal(result.display.restored.changed,0,'zero warp matches the stock canvas');
    report.push(result);await page.close();console.log(backend+' shader, reduced motion and coarse profile passed');
  }
}finally{await fs.writeFile('evidence/mushroom-shader-browser.json',JSON.stringify(report,null,2)+'\n');await browser.close();}
