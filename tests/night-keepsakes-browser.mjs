import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const report={checks:[],errors:[],cars:{},limitations:['Bay Rest is an explicit valid scenic review position. Actual audio creates each listening record.','Raw controller-style rays and the real XR grab/release API verify interaction logic; headset comfort is not measured.']};
function wave(){
  const rate=22050,frames=rate*4,b=Buffer.alloc(44+frames*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(frames*2,40);
  for(let i=0;i<frames;i++)b.writeInt16LE(Math.round(12000*(Math.sin(i/rate*Math.PI*2*220)*.7+Math.sin(i/rate*Math.PI*2*330)*.3)),44+i*2);return b;
}
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
let page;
const check=text=>{report.checks.push(text);console.log(text);};
try{
  for(const car of process.argv.includes('--master-only')?['master']:['master','original']){
    const context=await browser.newContext({viewport:{width:1440,height:900}});page=await context.newPage();page.on('pageerror',error=>report.errors.push(`${car}: ${error.message}`));
    await page.goto(new URL(`?scene=journey&car=${car}&debug=1`,origin).href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
    assert.equal(await page.evaluate(()=>window.__nightDrive.cockpit.glovebox.diagnostics().keepsakes.status),'ready');
    await page.locator('#settle-in').click();await page.keyboard.press('b');await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().door>1.8);
    const diag=()=>page.evaluate(()=>window.__nightDrive.cockpit.glovebox.diagnostics());
    const choose=name=>page.locator(`[data-gb-action="gb.${name}"]`).click();
    async function rayPress(action,name,back=false){
      const result=await page.evaluate(({action,name,back})=>{
        const a=window.__nightDrive,T=window.THREE;
        const visible=object=>{for(let node=object;node;node=node.parent)if(!node.visible)return false;return true;};
        const target=a.targets.find(t=>t.userData.action===action&&t.layers.test(a.camera.layers)&&visible(t));if(!target)throw new Error(`No active ${action}`);
        a.cockpit.car.updateMatrixWorld(true);a.camera.updateMatrixWorld(true);
        const q=target.getWorldQuaternion(new T.Quaternion()),normal=new T.Vector3(0,back?-1:1,0).applyQuaternion(q),point=target.getWorldPosition(new T.Vector3());
        const ray=new T.Raycaster(point.clone().addScaledVector(normal,.13),normal.clone().negate(),0,.3);
        const first=ray.intersectObjects(a.targets,false)[0]?.object;
        const screen=point.clone().project(a.camera);
        return{first:first?.userData.action,x:(screen.x+1)*innerWidth/2,y:(1-screen.y)*innerHeight/2,bodyLayers:a.cockpit.glovebox.items[name].hits.map(t=>t.layers.mask)};
      },{action,name,back});
      assert.equal(result.first,action,`free controller-style ray must reach ${action} before any enclosing body`);
      assert.ok(result.x>0&&result.x<1440&&result.y>0&&result.y<900,`${action} visible from the held pose`);
      await page.mouse.click(result.x,result.y);return result;
    }
    await choose('wallet');await page.keyboard.press('u');await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().keepsakes.walletOpen>.85);
    const first=(await diag()).keepsakes.wallet.entry.id;await rayPress('gb.walletNext','wallet');assert.notEqual((await diag()).keepsakes.wallet.entry.id,first);
    await rayPress('gb.walletPrev','wallet');assert.equal((await diag()).keepsakes.wallet.entry.id,first);
    while((await diag()).keepsakes.wallet.entry.id!=='night-demo')await rayPress('gb.walletNext','wallet');
    await page.evaluate(()=>{const a=window.__nightDrive;Object.assign(a.state,{x:687.5,z:-6.65,heading:-Math.PI/2,roadHeight:0,roadSegment:'overlook',speed:0,gear:'P',parked:true,cruise:false});});
    await rayPress('gb.walletLoad','wallet');
    await page.waitForFunction(()=>{const a=window.__nightDrive;return a.audio.listeningState(a.state).audible&&a.nightMemories.snapshot({limit:32}).receipts.some(r=>r.place==='Bay Rest'&&r.music.id==='night-demo');},null,{timeout:25000});
    assert.equal(await page.evaluate(()=>window.__nightDrive.state.ignition),false);assert.equal(await page.evaluate(()=>window.__nightDrive.state.cruise),false);
    await page.screenshot({path:`evidence/night-keepsakes-${car}-wallet.png`});
    check(`${car}: authored wallet hinge and raw-ray tabs browse/load actual music without starting the engine`);

    await page.locator('#wallet-files').setInputFiles({name:'Kept Night.wav',mimeType:'audio/wav',buffer:wave()});
    await page.waitForFunction(()=>window.__nightDrive.audio.cassetteWallet().entries.some(e=>e.title==='Kept Night.wav'&&e.saved),null,{timeout:30000});
    const tape=await page.evaluate(()=>window.__nightDrive.audio.cassetteWallet().entries.find(e=>e.title==='Kept Night.wav'));
    await page.waitForFunction(id=>window.__nightDrive.nightMemories.snapshot({limit:32}).receipts.some(r=>r.music.id===id&&r.place==='Bay Rest'),tape.id,{timeout:25000});
    await page.locator('[data-gb-action="gb.walletRemember"]').click();
    await page.waitForFunction(id=>!!window.__nightDrive.nightMemories.jcard(id).favoritePreset,tape.id);
    await page.keyboard.press('p');await page.waitForTimeout(500);
    await page.screenshot({path:`evidence/night-keepsakes-${car}-jcard.png`});
    check(`${car}: physical wallet UI saves real local audio; its J-card keeps the actual stop and chosen preset`);

    await choose('receipt');await page.waitForTimeout(450);
    assert.ok((await diag()).keepsakes.receipt.count>=2);assert.equal((await diag()).keepsakes.receipt.entry.place,'Bay Rest');
    await page.screenshot({path:`evidence/night-keepsakes-${car}-receipt-front.png`});
    await page.keyboard.press('u');await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().keepsakes.receiptFlip>.9);
    await page.waitForTimeout(300);await page.screenshot({path:`evidence/night-keepsakes-${car}-receipt-back.png`});
    const receipt=(await diag()).keepsakes.receipt.entry.id;await rayPress('gb.receiptNext','receipt',true);await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().keepsakes.receiptFlip<.1);
    assert.notEqual((await diag()).keepsakes.receipt.entry.id,receipt);await rayPress('gb.receiptPrev','receipt');
    check(`${car}: truthful listening slips flip and browse on both faces with unblocked free-hand rays`);
    await page.locator('#glovebox-place').selectOption('door-pocket');await page.locator('#glovebox-leave').click();
    await choose('postcard');await page.waitForTimeout(450);assert.equal((await diag()).keepsakes.postcard.entry.place,'Bay Rest');
    await page.screenshot({path:`evidence/night-keepsakes-${car}-postcard-front.png`});await page.keyboard.press('u');await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().keepsakes.postcardFlip>.9);
    await page.waitForTimeout(300);await page.screenshot({path:`evidence/night-keepsakes-${car}-postcard-back.png`});await rayPress('gb.postcardNext','postcard',true);
    await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().keepsakes.postcardFlip<.1);await rayPress('gb.postcardPrev','postcard');
    await page.locator('#glovebox-place').selectOption('door-pocket');await page.locator('#glovebox-leave').click();
    check(`${car}: postcard art and reverse keep a real place/song/date; both paper props fit remembered map-pocket slots`);

    await page.evaluate(()=>window.__nightDrive.nightMemories.flush());await page.reload();await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
    assert.ok(await page.evaluate(id=>window.__nightDrive.audio.cassetteWallet().entries.some(e=>e.id===id&&e.saved),tape.id));
    await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().keepsakes.receipt.count>=2);
    const restored=await diag();assert.equal(restored.storage.homes.receipt,'door-pocket');assert.equal(restored.storage.homes.postcard,'door-pocket');assert.equal(restored.modes.receipt,'stored');assert.equal(restored.modes.postcard,'stored');
    const grabbed=await page.evaluate(()=>{
      const a=window.__nightDrive,k=a.cockpit.glovebox,T=window.THREE,p=k.items.receipt.hits[0].getWorldPosition(new T.Vector3());k.xrItems.track(0,p,new T.Quaternion());return k.xrItems.grab(0,p,.03);
    });assert.equal(grabbed,true);await page.waitForTimeout(150);
    const released=await page.evaluate(()=>{
      const k=window.__nightDrive.cockpit.glovebox,T=window.THREE;k.xrItems.use(0);const back=k.diagnostics().keepsakes.receipt.back;
      const p=k.storageMounts['door-pocket'].getWorldPosition(new T.Vector3());k.xrItems.track(0,p,new T.Quaternion());k.xrItems.release(0);return{back,mode:k.diagnostics().modes.receipt,home:k.diagnostics().storage.homes.receipt};
    });assert.deepEqual(released,{back:true,mode:'stored',home:'door-pocket'});
    assert.equal(await page.evaluate(()=>window.__nightDrive.state.tape),false);assert.equal(await page.evaluate(()=>window.__nightDrive.state.ignition),false);
    report.cars[car]={tape,restored:{storage:restored.storage,keepsakes:restored.keepsakes}};
    check(`${car}: audio bytes, paper records and actual compartment homes survive reload; transport stays paused`);
    await context.close();
  }
  assert.deepEqual(report.errors,[]);
}catch(error){report.failure=error.stack;await page?.screenshot({path:'evidence/night-keepsakes-failure.png'}).catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/night-keepsakes-browser.json',JSON.stringify(report,null,2)+'\n');await browser.close();}
