import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createJourneyLayout} from '../src/z31/journeyLayout.js';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const relocation=createJourneyLayout().segments.find(segment=>segment.id==='approach').samples.find(sample=>sample.distance>=100);
const report={checks:[],cars:{},errors:[],limitations:['XR storage release uses the kit’s real public hand API; headset comfort is not measured.']};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const check=name=>{report.checks.push(name);console.log(name);};
let page;
try{
  for(const car of process.argv.includes('--master-only')?['master']:['master','original']){
    const context=await browser.newContext({viewport:{width:1440,height:900}});page=await context.newPage();
    page.on('pageerror',e=>report.errors.push(`${car}: ${e.message}`));
    await page.addInitScript(()=>{if(!sessionStorage.getItem('storage-test')){localStorage.removeItem('z31.cabin-storage.v1');sessionStorage.setItem('storage-test','1');}});
    await page.goto(new URL(`?scene=journey&car=${car}&debug=1`,origin).href);
    await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
    await page.locator('#settle-in').click();await page.keyboard.press('b');
    await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().door>1.8);
    const diagnostics=()=>page.evaluate(()=>window.__nightDrive.cockpit.glovebox.diagnostics());
    const choose=id=>page.locator(`[data-gb-action="gb.${id}"]`).click();
    async function leave(spot){await page.locator('#glovebox-place').selectOption(spot);await page.locator('#glovebox-leave').click();}
    await choose('map');await page.keyboard.press('u');
    await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().mapOpen>.8);
    assert.equal((await diagnostics()).journey.chapter,'departure');
    await page.screenshot({path:`evidence/cabin-storage-${car}-roadbook.png`});
    await leave('door-pocket');assert.equal((await diagnostics()).storage.homes.map,'door-pocket');
    await choose('manual');await page.keyboard.press('u');
    await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().manualOpen>.8);
    await page.screenshot({path:`evidence/cabin-storage-${car}-manual.png`});
    await page.keyboard.press('q');
    check(`${car}: physical road map and current-night manual open; map has a remembered door-pocket home`);

    await choose('lighter');await page.keyboard.press('u');await choose('pipe');await page.keyboard.press('u');
    await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().pipeLit);
    await page.waitForFunction(()=>!window.__nightDrive.cockpit.glovebox.diagnostics().left);
    await page.keyboard.press('q');await choose('lighter');await leave('armrest');
    await choose('eightball');
    assert.equal(await page.locator('#glovebox-place option[value="armrest"]').isDisabled(),true);
    await page.evaluate(()=>window.__nightDrive.activate('gb.store.armrest'));
    assert.equal((await diagnostics()).hand,'eightball');assert.equal((await diagnostics()).storage.homes.lighter,'armrest');
    await page.keyboard.press('q');await page.keyboard.press('b');
    await page.waitForTimeout(650);
    assert.equal((await diagnostics()).modes.map,'stored');assert.equal((await diagnostics()).modes.lighter,'stored');
    check(`${car}: lighter/pipe pairing survives; one-item armrest capacity rejects overlap without losing held items`);

    await page.evaluate(()=>{const a=window.__nightDrive,k=a.cockpit.glovebox,T=window.THREE;a.camera.lookAt(k.items.map.group.getWorldPosition(new T.Vector3()));a.camera.updateMatrixWorld(true);});
    const point=await page.evaluate(()=>window.__nightDrive.project('gb.map'));await page.mouse.click(point.x,point.y);
    assert.equal((await diagnostics()).hand,'map');await page.keyboard.press('q');
    const before=await page.evaluate(()=>window.__nightDrive.cockpit.glovebox.items.map.group.getWorldPosition(new window.THREE.Vector3()).toArray());
    await page.evaluate(()=>window.__nightDrive.activate('doorR'));await page.waitForTimeout(800);
    const after=await page.evaluate(()=>window.__nightDrive.cockpit.glovebox.items.map.group.getWorldPosition(new window.THREE.Vector3()).toArray());
    assert.ok(Math.hypot(...after.map((v,i)=>v-before[i]))>.10,'stored map follows its moving passenger door');
    await page.evaluate(()=>{const a=window.__nightDrive;a.activate('doorR');a.camera.rotation.set(-.44,-.56,0,'YXZ');});await page.waitForTimeout(650);
    await page.screenshot({path:`evidence/cabin-storage-${car}-placed.png`});
    await page.evaluate(()=>{const a=window.__nightDrive;a.camera.lookAt(a.cockpit.glovebox.storageMounts.armrest.getWorldPosition(new window.THREE.Vector3()));});
    await page.screenshot({path:`evidence/cabin-storage-${car}-armrest.png`});
    check(`${car}: closed-glovebox physical pickup returns to pocket and follows the moving door`);

    const xr=await page.evaluate(()=>{
      const a=window.__nightDrive,k=a.cockpit.glovebox,T=window.THREE,it=k.items.map,p=it.group.localToWorld(new T.Vector3(.047,.003,0)),q=new T.Quaternion();
      k.xrItems.track(0,p,q);const grabbed=k.xrItems.grab(0,p,.08);const held=k.diagnostics().vrHands.includes('map');
      const pocket=k.storageMounts['door-pocket'].getWorldPosition(new T.Vector3());k.xrItems.track(0,pocket,q);k.xrItems.release(0);
      return{grabbed,held,home:k.diagnostics().storage.homes.map,mode:k.diagnostics().modes.map};
    });
    assert.deepEqual(xr,{grabbed:true,held:true,home:'door-pocket',mode:'stored'});
    check(`${car}: real XR grab/release API places paper in the nearby authored pocket`);
    const resets=(await diagnostics()).mapTrail.resets;
    await page.evaluate(p=>{Object.assign(window.__nightDrive.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadSegment:p.segmentId});},relocation);
    await page.waitForFunction(before=>window.__nightDrive.cockpit.glovebox.diagnostics().mapTrail.resets>before,resets);
    assert.equal((await diagnostics()).mapTrail.points,1);
    check(`${car}: external relocation resets the paper trail instead of drawing a false connecting road`);
    await page.reload();await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
    const restored=await diagnostics();assert.equal(restored.hand,null);assert.equal(restored.lighterLit,false);assert.equal(restored.pipeLit,false);
    assert.equal(restored.storage.homes.map,'door-pocket');assert.equal(restored.storage.homes.lighter,'armrest');
    assert.equal(restored.modes.map,'stored');assert.equal(restored.modes.lighter,'stored');
    await page.locator('#settle-in').click();
    await page.evaluate(()=>{const a=window.__nightDrive;if(a.state.tapeIndex===0)a.activate('swapTape');});await page.keyboard.press('p');
    await page.waitForFunction(()=>{const a=window.__nightDrive;return !a.state.ignition&&a.milkdrop.diagnostics().active&&a.milkdrop.diagnostics().frames>5;},null,{timeout:25000});
    await page.waitForFunction(()=>document.querySelector('#vibe-status').textContent.includes('Bass, melody'));
    await page.evaluate(()=>window.__nightDrive.camera.rotation.set(-.19,-.53,0,'YXZ'));
    await page.screenshot({path:`evidence/cabin-storage-${car}-listening.png`});
    await page.keyboard.press('p');await page.waitForFunction(()=>!window.__nightDrive.milkdrop.diagnostics().active);
    await page.waitForFunction(()=>document.querySelector('#vibe-status').textContent.includes('Play tape or radio'));
    check(`${car}: real engine-off music animates MilkDrop, and pausing it stops visual feedback`);
    report.cars[car]={storage:restored.storage,xr};
    check(`${car}: reload restores actual prop homes without restoring hands, flames or a lit pipe`);
    await context.close();
  }
  assert.deepEqual(report.errors,[]);
}catch(error){report.failure=error.stack;await page?.screenshot({path:'evidence/cabin-storage-failure.png'}).catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/cabin-storage-browser.json',JSON.stringify(report,null,2)+'\n');await browser.close();}
