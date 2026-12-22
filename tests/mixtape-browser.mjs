import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
// Two original notes, long enough for the audio analyser to settle.
function note(name,hz){
  const rate=16000,count=rate*6,buffer=Buffer.alloc(44+count*2);
  buffer.write('RIFF');buffer.writeUInt32LE(buffer.length-8,4);buffer.write('WAVEfmt ',8);
  buffer.writeUInt32LE(16,16);buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(1,22);
  buffer.writeUInt32LE(rate,24);buffer.writeUInt32LE(2*rate,28);buffer.writeUInt16LE(2,32);
  buffer.writeUInt16LE(16,34);buffer.write('data',36);buffer.writeUInt32LE(count*2,40);
  for(let i=0;i<count;i++){
    const a=Math.min(1,i/1600,(count-i)/1600);
    buffer.writeInt16LE(Math.round(Math.sin(i*hz*Math.PI*2/rate)*a*9500),44+2*i);
  }
  return {name:name+'.wav',mimeType:'audio/wav',buffer};
}
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const report={errors:[],checks:[]};
const check=m=>{console.log(m);report.checks.push(m);};
page.on('pageerror',error=>report.errors.push(error.message));
page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text().slice(0,300));});
const wait=(fn,timeout=18000)=>page.waitForFunction(fn,null,{timeout});
const button=k=>page.locator('[data-gb-action="gb.'+k+'"]').click({timeout:12000});
const wallet=()=>page.evaluate(()=>window.__nightDrive.audio.cassetteWallet());
const peak=()=>page.evaluate(()=>{
  const tap=window.mixProbes.get(window.__nightDrive.audio.visualizerSource().context);
  const levels=new Float32Array(tap.frequencyBinCount);
  tap.getFloatFrequencyData(levels);
  const db=Math.max(...levels);
  return {db,hz:levels.indexOf(db)*tap.context.sampleRate/tap.fftSize};
});
const snap=label=>page.screenshot({path:'evidence/mixtape-'+label+'.png'});
try{
  await page.addInitScript(()=>{
    // A read-only branch after the volume control on the game's own master.
    const connect=AudioNode.prototype.connect;
    window.mixProbes=new WeakMap();
    AudioNode.prototype.connect=function(destination,...args){
      if(destination===this.context.destination&&this.context instanceof AudioContext&&!window.mixProbes.has(this.context)){
        const analyser=this.context.createAnalyser();
        window.mixProbes.set(this.context,analyser);
        analyser.fftSize=8192;analyser.smoothingTimeConstant=0;
        connect.call(this,analyser);
      }
      return connect.call(this,destination,...args);
    };
  });
  await page.goto(new URL('?drive=nsane&car=master',origin).href);
  await wait(()=>window.__nightDrive?.ready,190000);
  await page.locator('#night-bay').click();
  await wait(()=>window.__nightDrive.coastJourney.roadbook().stop.available);
  await page.locator('[data-rest="dismiss"]').click();
  await page.keyboard.press('b');await button('wallet');
  await page.locator('#wallet-files').setInputFiles([note('Signal from Bay 03',440),note('Room above the bar',660)]);
  await wait(()=>window.__nightDrive.audio.cassetteWallet().entries.filter(t=>t.source==='local').length===2);
  await wait(()=>!document.querySelector('[data-gb-action="gb.mixToggle"]').disabled);
  const id=(await wallet()).selectedId;
  assert.ok(id.startsWith('local-'));
  await button('mixToggle');
  for(let i=0;i<4;i++){
    await button('next');
    const other=await page.evaluate(()=>window.__nightDrive.cockpit.glovebox.diagnostics().keepsakes.wallet.entry);
    if(other.source==='local'&&other.id!==id)break;
  }
  await button('mixToggle');
  const order=(await wallet()).mixtape.ids;
  assert.equal(order.length,2);assert.equal(order[0],id);
  assert.equal(await page.locator('#mixtape li').count(),2);
  await button('mixPlay');
  await wait(()=>window.__nightDrive.audio.diagnostics().mediaTime>1.5);
  report.first=await peak();
  assert.ok(Math.abs(report.first.hz-440)<8&&report.first.db>-65,JSON.stringify(report.first));
  await snap('playing');
  await page.waitForFunction(id=>{const a=window.__nightDrive.audio;return a.cassetteWallet().selectedId===id&&a.diagnostics().mediaTime>1.2;},order[1]);
  report.second=await peak();
  assert.ok(Math.abs(report.second.hz-660)<8&&report.second.db>-65,JSON.stringify(report.second));
  check('Two local tracks advance in order and reach the master at distinct measured pitches.');
  await wait(()=>window.__nightDrive.audio.diagnostics().soundscape.events.deckStops===1);
  assert.equal((await wallet()).mixtape.current,null);
  assert.ok(await page.evaluate(()=>!window.__nightDrive.state.ignition&&!window.__nightDrive.state.tape));
  await snap('ended');check('A single end stop leaves the Z parked.');
  await button('mixPlay');
  await wait(()=>window.__nightDrive.audio.diagnostics().mediaTime>.5);
  await button('mixPlay');
  assert.equal((await wallet()).mixtape.current,null);
  assert.equal(await page.evaluate(()=>window.__nightDrive.audio.diagnostics().mediaPaused),false);
  await page.reload();await wait(()=>window.__nightDrive?.ready,190000);
  const restored=await wallet();
  assert.deepEqual(restored.mixtape.ids,order);assert.equal(restored.mixtape.current,null);
  assert.equal(await page.evaluate(()=>window.__nightDrive.audio.diagnostics().mediaPaused),true);
  check('Leaving keeps the current song. Reload remembers the sleeve in silence.');
  assert.deepEqual(report.errors,[]);report.passed=true;
}catch(error){
  report.failure=error.message;await snap('failure').catch(()=>{});throw error;
}finally{
  await fs.writeFile('evidence/mixtape-audio.json',JSON.stringify(report,null,2));await browser.close();
}
