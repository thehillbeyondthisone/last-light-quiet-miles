import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5205/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text());}});
const result={errors};
try{
  await page.goto(new URL('?scene=journey&debug=1&quest=0',origin).href);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  result.start=await page.evaluate(()=>window.__nightDrive.skyRibbons?.diagnostics().artwork);
  await page.waitForFunction(()=>window.__nightDrive.skyRibbons?.diagnostics().artwork.status==='ready');
  result.backend=await page.evaluate(()=>window.__nightDrive.diagnostics().backend);
  await page.evaluate(()=>{
    const a=window.__nightDrive,p=a.road.layout.segments.find(s=>s.id==='highway').samples.find(p=>p.distance>850&&!p.covered);
    Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadPitch:p.pitch,roadSegment:p.segmentId,
      speed:0,steer:0,cruise:false,parked:true,gear:'P'});
    a.settings.set('dmtAudio',false);a.settings.set('dmtEvolution','hold');a.settings.set('dmtIntensity',1);
    a.settings.set('dmtMode',true);document.body.classList.add('ui-hidden');
  });
  await page.waitForFunction(()=>window.__nightDrive.skyRibbons.uniforms.vision.value>.95);
  await page.evaluate(()=>{const a=window.__nightDrive;a.renderer.setAnimationLoop(null);
    // A seated upward glance; sky remains in its route orientation.
    a.camera.rotation.x=.25;
  });
  for(const [name,time] of [['hints',25],['elusive',36],['clear',50],['dissolved',80]]){
    result[name]=await page.evaluate(time=>{
      const a=window.__nightDrive,s=a.skyRibbons;
      s.uniforms.visionClock.value=time;s.update(a.state,0);a.atmosphere.update(a.state,0);
      if(a.pipeline){a.pipeline.syncCameras(a.camera);a.pipeline.post.render();}
      else a.renderer.render(a.rig.parent,a.camera);
      return s.diagnostics();
    },time);
    await page.screenshot({path:`evidence/sky-artwork-drive-${name}.png`});
  }
  result.height=await page.evaluate(async()=>{
    const a=window.__nightDrive,r=a.renderer,h=a.atmosphere.height.renderTarget,s=a.skyRibbons;
    const read=async visible=>{s.root.visible=visible;for(let i=0;i<4;i++)a.atmosphere.update(a.state,0);
      return Array.from(await r.readRenderTargetPixelsAsync(h,0,0,h.width,h.height));};
    const on=await read(true),off=await read(false);s.root.visible=true;
    return {identical:on.every((v,i)=>v===off[i]),pixels:on.length};
  });
  assert.equal(result.clear.artwork.active,true);assert.equal(result.dissolved.artwork.active,false);
  assert.equal(result.clear.additionalRenderTargets,0);assert.equal(result.clear.additionalPostPasses,0);
  assert.equal(result.height.identical,true,'Sky cannot change the rain collision height map');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(result,null,2));
}catch(error){result.error=error.stack;await page.screenshot({path:'evidence/sky-artwork-drive-failure.png'});throw error;}
finally{await fs.writeFile('evidence/sky-artwork-drive-tests.json',JSON.stringify(result,null,2));await browser.close();}
