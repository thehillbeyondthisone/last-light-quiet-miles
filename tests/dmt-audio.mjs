// Real Web Audio rendering plus the desktop/settings/controller integration.
// Run against the loopback launcher after npm run build.
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const source=await fs.readFile(new URL('../src/z31/dmtSoundscape.js',import.meta.url));
const fixture=createServer((req,res)=>{
  res.setHeader('Content-Type',req.url==='/sound.js'?'text/javascript':'text/html');
  res.end(req.url==='/sound.js'?source:'<!doctype html><title>DMT audio render</title>');
});
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
page.on('pageerror',error=>{errors.push(error.message);console.error('Browser error:',error.message);});
const result={errors,checks:[]};
async function waitForGame(){
  await page.waitForFunction(()=>window.__nightDrive?.ready||window.__nightDrive?.startup?.().failed,null,{timeout:180000});
  const startup=await page.evaluate(()=>window.__nightDrive.startup());
  assert.equal(startup.failed,false,await page.locator('#startup-status').textContent());
  console.log(`Game ready in ${startup.readyMs} ms.`);
}
try{
  await page.goto(`http://127.0.0.1:${fixture.address().port}`);
  result.render=await page.evaluate(async()=>{
    const {createDmtSoundscape}=await import('/sound.js');
    const sr=16000,ctx=new OfflineAudioContext(2,sr*12,sr),sound=createDmtSoundscape(ctx,ctx.destination);
    sound.update({enabled:false,volume:.5});const lazy=sound.diagnostics();
    sound.update({enabled:true,volume:.5});const started=sound.diagnostics();
    // Rendering the actual browser graph catches routing and gain mistakes
    // which a mocked AudioContext or source-text assertion cannot establish.
    const quieter=ctx.suspend(4).then(()=>{sound.update({enabled:true,volume:.125});return ctx.resume();});
    const off=ctx.suspend(7).then(()=>{sound.update({enabled:false,volume:.125});return ctx.resume();});
    const buffer=await ctx.startRendering();await Promise.all([quieter,off]);
    const amplitude=(channel,hz,start)=>{
      const data=buffer.getChannelData(channel),offset=Math.round(start*sr);let re=0,im=0;
      for(let i=0;i<sr;i++){const phase=2*Math.PI*hz*i/sr;re+=data[offset+i]*Math.cos(phase);im+=data[offset+i]*Math.sin(phase);}
      return 2*Math.hypot(re,im)/sr;
    };
    const rms=(start,end)=>{
      let sum=0,peak=0,count=0;
      for(let channel=0;channel<2;channel++){
        const data=buffer.getChannelData(channel);
        for(let i=Math.round(start*sr);i<Math.round(end*sr);i++){sum+=data[i]*data[i];peak=Math.max(peak,Math.abs(data[i]));count++;}
      }
      return{rms:Math.sqrt(sum/count),peak};
    };
    const output={lazy,started,left250:amplitude(0,250,2),left256:amplitude(0,256,2),right250:amplitude(1,250,2),right256:amplitude(1,256,2),
      quieter250:amplitude(0,250,6),on:rms(2,3),tail:rms(11,12),whole:rms(0,12)};
    sound.dispose();
    sound.update({enabled:true,volume:.4});sound.update({enabled:true,volume:.4,muted:true});output.muted=sound.diagnostics();
    sound.update({enabled:true,volume:.4});sound.update({enabled:true,volume:.4,hidden:true});output.hidden=sound.diagnostics();
    sound.update({enabled:true,volume:.4,experience:{amount:0}});sound.update({enabled:false,volume:.4,experience:{amount:0}});
    output.zeroExit=sound.diagnostics();
    sound.dispose();return output;
  });
  const r=result.render;
  assert.equal(r.lazy.built,false);assert.ok(r.started.sources>0&&r.started.sources<16);
  assert.ok(r.left250>.014&&r.right256>.014,'both carrier tones must be audible');
  assert.ok(r.left250>r.right250*15&&r.right256>r.left256*15,'carriers must stay in their own ear');
  assert.ok(r.quieter250/r.left250>.2&&r.quieter250/r.left250<.35,'volume must scale the actual carrier amplitude');
  assert.ok(r.tail.rms<r.on.rms*.01,'leaving DMT must fade the entire ambient/reverb output');
  assert.ok(r.whole.peak<.5&&Number.isFinite(r.whole.rms),'bounded finite audio without clipping');
  assert.equal(r.muted.built,false);assert.equal(r.hidden.built,false);
  assert.equal(r.zeroExit.fadingOut,true,'a zero-gain onset still releases its sources when disabled');
  result.checks.push('offline rendering: ear separation, amplitude, fades, headroom, mute and hidden cleanup');
  console.log('Rendered audio: 250 Hz left / 256 Hz right, volume and fade verified.');

  // Hold the visual state constant during each real audio render. A timbre
  // comparison, with matching output gain, detects broken sensory routing.
  result.sensory=await page.evaluate(async()=>{
    const {createDmtSoundscape}=await import('/sound.js');
    async function render(experience,texture=.6){
      const sr=16000,ctx=new OfflineAudioContext(2,sr*4,sr),sound=createDmtSoundscape(ctx,ctx.destination);
      sound.update({enabled:true,volume:.5,experience,texture});
      const diagnostics=sound.diagnostics(),buffer=await ctx.startRendering();
      const data=buffer.getChannelData(0).slice(sr*2,sr*3);sound.dispose();return{diagnostics,data};
    }
    const shallow={clock:2,amount:.75,breath:.1,openness:.1,pressure:.1,resonance:.1};
    const open={...shallow,breath:.9,openness:.9,pressure:.9,resonance:.9};
    const a=await render(shallow),b=await render(open),dry=await render(open,0),zero=await render({...open,amount:0});
    const rms=data=>Math.sqrt(data.reduce((sum,value)=>sum+value*value,0)/data.length);
    const difference=(a,b)=>rms(a.map((value,i)=>value-b[i]));
    return{shallow:a.diagnostics,open:b.diagnostics,shapeDifference:difference(a.data,b.data),
      textureDifference:difference(b.data,dry.data),zero:rms(zero.data),finite:[a,b,dry,zero].every(r=>r.data.every(Number.isFinite))};
  });
  assert.ok(result.sensory.shapeDifference>1e-4,'visual expansion must change actual audio timbre');
  assert.ok(result.sensory.textureDifference>1e-5,'texture control must change rendered audio');
  assert.equal(result.sensory.zero,0,'zero visual envelope silences the complete soundscape');
  assert.equal(result.sensory.finite,true);
  assert.equal(result.sensory.open.sensory.linked,true);
  result.checks.push('actual audio timbre follows visual expansion; texture-off and exact zero envelope verified');

  await page.addInitScript(()=>{
    const NativeAudioContext=window.AudioContext,connect=AudioNode.prototype.connect;
    window.__dmtTestContexts=[];window.__dmtTestOutputs=[];
    window.AudioContext=new Proxy(NativeAudioContext,{construct(target,args){const context=Reflect.construct(target,args);window.__dmtTestContexts.push(context);return context;}});
    AudioNode.prototype.connect=function(destination,...args){
      const value=connect.call(this,destination,...args);
      if(destination===this.context.destination){const tap=this.context.createAnalyser();tap.fftSize=2048;connect.call(this,tap);window.__dmtTestOutputs.push(tap);}
      return value;
    };
  });
  const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
  url.searchParams.set('scene','journey');url.searchParams.set('xrtest','1');url.searchParams.set('debug','1');
  await page.goto(url.href);await waitForGame();
  const diagnostic=()=>page.evaluate(()=>window.__nightDrive.audio.diagnostics());
  const outputRms=()=>page.evaluate(()=>Math.max(0,...window.__dmtTestOutputs.map(tap=>{
    const data=new Float32Array(tap.fftSize);tap.getFloatTimeDomainData(data);
    return Math.sqrt(data.reduce((sum,value)=>sum+value*value,0)/data.length);
  })));
  assert.equal((await diagnostic()).context,'not started');
  await page.locator('#dmt-enabled').check();
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().dmtSoundscape?.active);
  assert.equal(await page.evaluate(()=>window.__nightDrive.state.ignition),false);
  assert.equal(await page.evaluate(()=>window.__nightDrive.state.tape),false);
  await page.waitForTimeout(1200);assert.ok(await outputRms()>1e-4);
  result.checks.push('DMT checkbox starts audible ambience with ignition and tape off; no autoplay before gesture');
  await page.locator('#dmt-audio-volume').press('Home');
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().dmtSoundscape?.active===false);
  assert.equal(await page.locator('#dmt-audio-level').textContent(),'0%');
  await page.locator('#dmt-audio-volume').press('End');
  await page.locator('#dmt-audio-volume').press('ArrowLeft');
  assert.equal(await page.locator('#dmt-audio-level').textContent(),'99%');
  await page.locator('#mute').click();await page.waitForTimeout(400);
  assert.ok(await outputRms()<1e-5);assert.equal((await diagnostic()).dmtSoundscape.built,false);
  await page.locator('#mute').click();
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().dmtSoundscape?.active);
  await page.evaluate(()=>{const a=window.__nightDrive;a.state.volume=0;a.audio.update(a.state);});
  assert.equal((await diagnostic()).dmtSoundscape.active,true);
  result.checks.push('volume slider, global mute/unmute and independent stereo volume');
  await page.locator('#dmt-audio-enabled').uncheck();
  await page.waitForFunction(()=>!window.__nightDrive.audio.diagnostics().dmtSoundscape?.built,null,{timeout:8000});
  assert.equal(await page.locator('#dmt-enabled').isChecked(),true);
  await page.locator('#dmt-audio-enabled').check();
  await page.evaluate(()=>document.activeElement?.blur());await page.keyboard.press('g');
  assert.equal(await page.locator('#dmt-enabled').isChecked(),false);
  await page.keyboard.press('g');
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().dmtSoundscape?.active);
  assert.equal(await page.evaluate(()=>window.__dmtTestContexts.length),1);
  result.checks.push('independent audio switch releases sources; G fades with vision; repeated toggles share one context');

  // Real emulated controller rays use the same cabin targets as a headset.
  await page.locator('#quality').selectOption('low');
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>12,null,{timeout:90000});
  async function nextXRFrames(){
    const before=await page.evaluate(()=>window.__nightDrive.xr.diagnostics().frames);
    await page.waitForFunction(before=>window.__nightDrive.xr.diagnostics().frames>before+1,before,{timeout:20000});
  }
  async function trigger(id){
    await page.evaluate(id=>{
      const a=window.__nightDrive,d=window.__xrDevice,target=a.targets.find(t=>t.userData.action===id);
      if(!target)throw new Error(`Missing controller target: ${id}`);
      const p=target.getWorldPosition(a.seat.clone());a.rig.worldToLocal(p);
      d.controllers.right.position.set(d.position.x+p.x,d.position.y+p.y,d.position.z+p.z+.24);
      d.controllers.right.quaternion.set(0,0,0,1);
    },id);
    await nextXRFrames();
    const ray=await page.evaluate(()=>{
      const a=window.__nightDrive,T=window.THREE;
      const c=[0,1].map(i=>a.renderer.xr.getController(i)).find(c=>c.userData.source?.handedness==='right');
      const origin=c.getWorldPosition(new T.Vector3()),direction=new T.Vector3(0,0,-1).applyQuaternion(c.getWorldQuaternion(new T.Quaternion()));
      return new T.Raycaster(origin,direction,0,2.5).intersectObjects(a.targets,false).slice(0,4).map(hit=>({action:hit.object.userData.action,distance:hit.distance}));
    });
    (result.controllerRays??=[]).push({expected:id,hits:ray});
    assert.equal(ray[0]?.action,id,`controller ray should reach ${id}: ${JSON.stringify(ray)}`);
    await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',1));await nextXRFrames();
    await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',0));await nextXRFrames();
  }
  await trigger('dmtAudio');assert.equal(await page.evaluate(()=>window.__nightDrive.settings.values.dmtAudio),false);
  await trigger('dmtAudio');assert.equal(await page.evaluate(()=>window.__nightDrive.settings.values.dmtAudio),true);
  await trigger('dmtQuieter');assert.equal(await page.evaluate(()=>window.__nightDrive.settings.values.dmtAudioVolume),94);
  await trigger('dmtLouder');assert.equal(await page.evaluate(()=>window.__nightDrive.settings.values.dmtAudioVolume),99);
  const route=await page.evaluate(()=>window.__nightDrive.settings.values.journeyRoute);
  await trigger('journeyRoute');assert.notEqual(await page.evaluate(()=>window.__nightDrive.settings.values.journeyRoute),route);
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);
  result.checks.push('emulated VR controller rays toggle ambience and adjust volume on the cabin accessory');

  await page.locator('#dmt-audio-enabled').uncheck();
  await page.reload();await waitForGame();
  assert.equal(await page.locator('#dmt-enabled').isChecked(),true);
  assert.equal(await page.locator('#dmt-audio-enabled').isChecked(),false);
  assert.equal(await page.locator('#dmt-audio-volume').inputValue(),'99');
  await page.locator('#debug-toggle').click();
  assert.equal(await page.locator('#debug-dmtAudio').isChecked(),false);
  assert.equal(await page.locator('#debug-dmtAudioVolume').inputValue(),'99');
  await page.locator('#debug-dmtAudio').check();
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().dmtSoundscape?.active);
  await page.locator('#close-debug').click();
  assert.equal(await page.locator('#dmt-audio-enabled').isChecked(),true);
  await page.locator('#dmt-audio-volume').scrollIntoViewIfNeeded();
  await page.screenshot({path:'evidence/dmt-audio-desktop.png'});
  result.checks.push('saved preferences survive reload and desktop/settings controls stay synchronized');
  result.audio=await diagnostic();
  result.link=await page.evaluate(()=>{
    const a=window.__nightDrive,experience=a.echoCity.visionJourney.senses;
    // One synchronous update isolates the wiring from the next animation tick.
    a.audio.update(a.state);return{experience:{...experience},sound:a.audio.diagnostics().dmtSoundscape};
  });
  assert.equal(result.link.sound.sensory.linked,true);
  for(const key of ['breath','openness','pressure','resonance'])assert.equal(result.link.sound.sensory[key],result.link.experience[key]);
  assert.ok(Math.abs(result.link.sound.targetGain-result.link.experience.amount*.99)<1e-8);
  assert.deepEqual(errors,[]);console.log(JSON.stringify(result.checks,null,2));
}catch(error){result.failure=error.stack;throw error;}
finally{
  await fs.writeFile('evidence/dmt-audio-tests.json',JSON.stringify(result,null,2));
  await browser.close();await new Promise(resolve=>fixture.close(resolve));
}
