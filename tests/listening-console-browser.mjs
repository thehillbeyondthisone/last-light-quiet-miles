import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

// Use npm start for the complete local cassette route, or a Vite URL for the
// built-in synth tape. NSANE's visual layout can be checked with either server.
const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const baseline=process.argv.includes('--baseline');
const report={checks:[],errors:[],views:{}};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
page.on('pageerror',e=>report.errors.push(e.message));
async function press(id){
  const point=await page.evaluate(id=>window.__nightDrive.project(id),id);
  assert.ok(point&&point.x>0&&point.x<1440&&point.y>0&&point.y<900,`${id} is in the passenger view`);
  await page.mouse.click(point.x,point.y);await page.waitForTimeout(100);
}
try{
  for(const car of ['master','original']){
    await page.goto(new URL(`?scene=journey&car=${car}&debug=1`,origin).href);
    await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
    await page.locator('#drive').click();
    await page.evaluate(()=>{const a=window.__nightDrive;a.activate('park');document.body.classList.add('ui-hidden');});
    await page.waitForTimeout(600);
    await page.screenshot({path:`evidence/listening-console-${baseline?'before':'after'}-${car}-forward.png`});
    await page.evaluate(()=>{window.__nightDrive.camera.rotation.set(-.19,-.53,0,'YXZ');});
    await page.waitForTimeout(250);
    await page.screenshot({path:`evidence/listening-console-${baseline?'before':'after'}-${car}-passenger.png`});
    report.views[car]=await page.evaluate(()=>{
      const a=window.__nightDrive,T=window.THREE;
      const bounds=o=>{const b=new T.Box3().setFromObject(o);return{min:b.min.toArray(),max:b.max.toArray()};};
      const panel=a.vibeControls.panel,visual=a.milkdrop.cabin;
      return{seat:a.seat.toArray(),mount:a.cockpit.accessoryMount.getWorldPosition(new T.Vector3()).toArray(),panel:bounds(panel),visual:bounds(visual),diagnostics:a.milkdrop.diagnostics(),hitActions:panel.children.filter(o=>o.userData.action).map(o=>o.userData.action)};
    });
    if(!baseline){
      const view=report.views[car];
      assert.equal(view.diagnostics.cabinLayout,'passenger-listening-console');
      assert.ok(view.visual.max[1]<view.seat[1]-.12,'display stays below seated horizon');
      assert.ok(view.panel.max[1]<view.seat[1]-.12,'control bank stays below seated horizon');
      assert.ok(view.visual.max[0]<view.panel.min[0]+.012,'screen and control bank do not overlap');
      assert.ok(view.hitActions.includes('milkdropNext')&&view.hitActions.includes('milkdropPrev'));
      const initial=await page.evaluate(()=>{const a=window.__nightDrive;a.settings.set('dmtAudioVolume',40);return{preset:a.milkdrop.diagnostics().presetKey,route:a.settings.values.journeyRoute};});
      await press('milkdropNext');assert.notEqual(await page.evaluate(()=>window.__nightDrive.milkdrop.diagnostics().presetKey),initial.preset);
      await press('milkdropPrev');assert.equal(await page.evaluate(()=>window.__nightDrive.milkdrop.diagnostics().presetKey),initial.preset);
      await press('dmtLouder');assert.equal(await page.evaluate(()=>window.__nightDrive.settings.values.dmtAudioVolume),45);
      await press('dmtQuieter');assert.equal(await page.evaluate(()=>window.__nightDrive.settings.values.dmtAudioVolume),40);
      await press('journeyRoute');assert.notEqual(await page.evaluate(()=>window.__nightDrive.settings.values.journeyRoute),initial.route);
      // The second cassette is the built-in synth, available on Vite and the
      // full local server without depending on a private local music file.
      await page.evaluate(()=>{const a=window.__nightDrive;if(a.state.tapeIndex===0)a.activate('swapTape');});
      await page.keyboard.press('p');
      await page.waitForFunction(()=>{const a=window.__nightDrive;return a.milkdrop.diagnostics().active&&a.milkdrop.diagnostics().frames>8;},null,{timeout:60000});
      report.views[car].active=await page.evaluate(()=>{
        const m=window.__nightDrive.milkdrop;m.visualizer.render();
        const gl=m.canvas.getContext('webgl2'),p=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4),buffer=gl.getParameter(gl.FRAMEBUFFER_BINDING);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,p);gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
        let lit=0;for(let i=0;i<p.length;i++)if(i%4!==3&&p[i]>12)lit++;
        return{...m.diagnostics(),lit};
      });
      assert.ok(report.views[car].active.lit>500,'real music renders nonempty GPU preset output');
      await page.screenshot({path:`evidence/listening-console-after-${car}-active.png`});
      await page.evaluate(()=>window.__nightDrive.activate('glovebox'));
      await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().door>1.8);
      await page.screenshot({path:`evidence/listening-console-after-${car}-glovebox.png`});
      await page.evaluate(()=>window.__nightDrive.activate('glovebox'));
      report.checks.push(`${car}: clear horizon, real key/volume/route clicks, live music preset output, glovebox opens`);
    }
  }
  if(!baseline){
    await page.goto(new URL('?drive=nsane&car=master&debug=1',origin).href);
    await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
    await page.locator('#drive').click();
    await page.evaluate(()=>{const a=window.__nightDrive;a.activate('park');a.camera.rotation.set(-.19,-.53,0,'YXZ');});
    assert.equal(await page.evaluate(()=>window.__nightDrive.milkdrop.cabin.position.x),0);
    assert.equal(await page.evaluate(()=>window.__nightDrive.targets.some(t=>t.userData.action==='milkdropNext')),false);
    await page.waitForTimeout(700);
    await page.screenshot({path:'evidence/listening-console-after-nsane-solo.png'});
    report.checks.push('NSANE: centered solo screen; overlay-only controls leave no invisible cabin targets');
  }
  assert.deepEqual(report.errors,[]);
}finally{
  await fs.writeFile(`evidence/listening-console-${baseline?'before':'after'}.json`,JSON.stringify(report,null,2));
  await browser.close();
}
