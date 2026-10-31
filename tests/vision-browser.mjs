import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
url.searchParams.set('scene','journey');url.searchParams.set('debug','1');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const result={url:url.href,errors};
try{
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  console.log('Journey loaded');
  await page.evaluate(()=>{
    const a=window.__nightDrive,p=a.road.layout.segments.find(s=>s.id==='highway').samples.find(p=>p.distance>820&&!p.covered);
    Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadPitch:p.pitch,roadSegment:p.segmentId,speed:0,steer:0,parked:true,gear:'P',cruise:false});
    a.settings.set('dmtMode',false);a.settings.set('echoAuto',false);
    document.body.classList.add('ui-hidden');
  });
  await page.waitForTimeout(1800);await page.screenshot({path:'evidence/vision-aurora.png'});
  await page.keyboard.press('g');await page.waitForFunction(()=>window.__nightDrive.skyRibbons.uniforms.vision.value>.65);
  assert.equal(await page.locator('#dmt-enabled').isChecked(),true);
  await page.screenshot({path:'evidence/vision-dmt.png'});
  result.dmt=await page.evaluate(()=>window.__nightDrive.diagnostics().skyRibbons);
  console.log('DMT keyboard and UI toggle rendered');
  result.gpu=await page.evaluate(async()=>{
    const a=window.__nightDrive,T=window.THREE,r=a.renderer,scene=a.rig.parent,loop=r.getAnimationLoop();r.setAnimationLoop(null);
    const target=new T.RenderTarget(480,300,{type:T.HalfFloatType}),sky=a.skyRibbons,e=a.echoCity;
    const draw=async()=>{scene.updateMatrixWorld(true);r.setRenderTarget(target);r.render(scene,a.camera);r.setRenderTarget(null);
      const data=await r.readRenderTargetPixelsAsync(target,0,0,480,300);return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);};
    const difference=(a,b)=>{let count=0,sum=0;for(let i=0;i<a.length;i++)if(i%4!==3){const d=Math.abs(a[i]-b[i]);sum+=d;if(d>.002)count++;}return{count,sum};};
    try{
      const eye=a.camera.matrixWorld.toArray();e.setEnabled(false);e.update(a.state,0);a.skylineReactions.update(a.state,0);
      const vision=sky.uniforms.vision.value;sky.uniforms.vision.value=0;e.vision.value=0;const night=await draw();
      sky.uniforms.vision.value=vision;e.vision.value=.75;const dmt=await draw();
      sky.uniforms.clock.value+=5;sky.uniforms.visionClock.value+=5;const motion=await draw();
      sky.uniforms.vision.value=0;e.vision.value=0;
      e.setEnabled(true);e.update(a.state,0,{},false,{gate:0});
      const triggered=e.trigger(a.state);if(!triggered)throw new Error('Manual pulse was rejected');
      e.update(a.state,0);sky.update(a.state,0);a.skylineReactions.update(a.state,0);
      const origin={...e.timeline.events.find(p=>p.strength>0)},pulseSamples=[];
      for(let step=0;step<110;step++){
        e.update(a.state,.1,{},false,{gate:0});sky.update(a.state,.1);a.skylineReactions.update(a.state,.1);
        if([4,14,29,49,79,109].includes(step)){
          const gain=e.pulse.uniforms.gain.value;e.pulse.uniforms.gain.value=0;const off=await draw();
          e.pulse.uniforms.gain.value=gain;const on=await draw();pulseSamples.push({seconds:(step+1)/10,...difference(off,on)});
        }
      }
      const height=async visible=>{sky.root.visible=visible;for(let i=0;i<3;i++)a.atmosphere.update(a.state,0);
        const rt=a.atmosphere.height.renderTarget;return Array.from(await r.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height));};
      const hOn=await height(true),hOff=await height(false);sky.root.visible=true;
      return{dmt:difference(night,dmt),skyMotion:difference(dmt,motion),pulseSamples,origin,
        heightIdentical:hOn.every((v,i)=>v===hOff[i]),eyeUnchanged:JSON.stringify(eye)===JSON.stringify(a.camera.matrixWorld.toArray())};
    }finally{r.setRenderTarget(null);target.dispose();r.setAnimationLoop(loop);}
  });
  assert.ok(result.gpu.dmt.count>500);assert.ok(result.gpu.skyMotion.count>100);
  assert.ok(result.gpu.pulseSamples.filter(p=>p.count>20).length>=3,'Pulse must remain visible as it travels');
  assert.equal(result.gpu.heightIdentical,true);assert.equal(result.gpu.eyeUnchanged,true);
  await page.evaluate(()=>{window.__nightDrive.skyRibbons.setQuality(true);window.__nightDrive.echoCity.setQuality(true);});
  await page.waitForTimeout(100);
  result.low=await page.evaluate(()=>({sky:window.__nightDrive.skyRibbons.diagnostics(),reach:window.__nightDrive.echoCity.pulse.uniforms.reach.value}));
  assert.equal(result.low.sky.canopy,false);assert.equal(result.low.sky.draws,1);assert.ok(result.low.reach<=420);
  await page.evaluate(()=>{window.__nightDrive.skyRibbons.setQuality(false);window.__nightDrive.echoCity.setQuality(false);});
  // Exercise the actual shared arc, drawing its phases through the full post
  // stack from the same parked viewpoint. No real-time minute-long wait.
  result.journey=[];
  for(const [name,seconds] of [['unfolding',27],['chamber',54],['return',81]]){
    const phase=await page.evaluate(({seconds})=>{
      const a=window.__nightDrive,j=a.echoCity.visionJourney;
      const remaining=Math.max(0,seconds-j.diagnostics().elapsed);
      for(let step=0;step<Math.ceil(remaining/.1);step++)j.update(Math.min(.1,remaining-step*.1));
      return j.diagnostics();
    },{seconds});
    assert.equal(phase.stage,name);result.journey.push(phase);
    await page.waitForTimeout(150);await page.screenshot({path:`evidence/vision-${name}.png`});
  }
  await page.evaluate(()=>{
    const input=document.querySelector('#debug-dmtEvolution');input.value='hold';input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>window.__nightDrive.echoCity.visionJourney.diagnostics().stage==='hold');
  await page.waitForFunction(()=>document.querySelector('#dmt-status').textContent.includes('Continuous morphing'));
  assert.equal(await page.locator('#debug-dmtEvolution').inputValue(),'hold');
  result.hold=await page.evaluate(()=>window.__nightDrive.echoCity.visionJourney.diagnostics());
  await page.evaluate(()=>{
    const input=document.querySelector('#debug-dmtEvolution');input.value='journey';input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.keyboard.press('g');await page.waitForFunction(()=>window.__nightDrive.settings.values.dmtMode===false);
  await page.evaluate(()=>{const a=window.__nightDrive,p=a.road.layout.segments.flatMap(s=>s.samples).find(p=>p.covered);
    Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadPitch:p.pitch,roadSegment:p.segmentId});});
  await page.waitForFunction(()=>window.__nightDrive.skyRibbons.uniforms.cover.value<.02);
  result.tunnel=true;
  result.final=await page.evaluate(()=>window.__nightDrive.diagnostics().echoCity);
  assert.deepEqual(errors,[]);console.log(JSON.stringify(result.gpu,null,2));
}catch(error){result.error=error.stack;await page.screenshot({path:'evidence/vision-failure.png'});throw error;}
finally{await fs.writeFile('evidence/vision-tests.json',JSON.stringify(result,null,2));await browser.close();}
