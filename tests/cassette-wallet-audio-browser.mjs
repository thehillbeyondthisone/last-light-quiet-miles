import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const base=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
function wave(hz){
  const rate=16000,count=rate*12,out=Buffer.alloc(44+count*2);
  out.write('RIFF');out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(rate,24);out.writeUInt32LE(rate*2,28);out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(count*2,40);
  for(let i=0;i<count;i++)out.writeInt16LE(Math.round(Math.sin(i/rate*hz*Math.PI*2)*9000),44+i*2);
  return out;
}
const report={checks:[],errors:[]};let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
  const context=await browser.newContext({viewport:{width:1440,height:900},timezoneId:'America/Chicago'}),page=await context.newPage();
  page.on('pageerror',error=>report.errors.push(error.message));
  const ready=()=>page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await page.goto(new URL('?scene=journey&car=master&debug=1',base).href);await ready();
  await page.locator('#settle-in').click();
  await page.locator('#audio-file').setInputFiles([{name:'Harbor Tape.wav',mimeType:'audio/wav',buffer:wave(440)},{name:'After the Tunnel.wav',mimeType:'audio/wav',buffer:wave(660)}]);
  await page.waitForFunction(()=>window.__nightDrive.audio.cassetteWallet().entries.filter(tape=>tape.source==='local').length===2);
  const files=await page.evaluate(()=>window.__nightDrive.audio.cassetteWallet().entries.filter(tape=>tape.source==='local'));
  assert.ok(files.every(tape=>tape.saved));assert.notEqual(files[0].id,files[1].id);
  report.checks.push('the multi-file picker saves two distinct audio payloads in the local cassette wallet');

  await page.evaluate(()=>{const a=window.__nightDrive,p=a.road.wayfinding.parking;Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,speed:0,gear:'P',parked:true,cruise:false});});
  for(const tape of files){
    await page.evaluate(id=>{const a=window.__nightDrive;return a.audio.selectCassette(id,a.state);},tape.id);
    await page.waitForFunction(id=>{const a=window.__nightDrive;return a.audio.listeningState(a.state).cassetteId===id&&a.audio.listeningState(a.state).audible&&a.audio.diagnostics().mediaTime>.5;},tape.id);
    await page.waitForFunction(id=>window.__nightDrive.nightMemories.snapshot({limit:32}).receipts.some(record=>record.kind==='listening'&&record.music.id===id&&record.place==='Bay Rest'),tape.id,{timeout:25000});
  }
  const saved=await page.evaluate(()=>window.__nightDrive.nightMemories.snapshot({limit:32}));
  const receipts=saved.receipts.filter(record=>record.kind==='listening');
  assert.equal(receipts.length,2);assert.equal(saved.postcards.filter(record=>record.place==='Bay Rest').length,1);
  for(const receipt of receipts){assert.ok(receipt.song&&receipt.weather.label&&Number.isFinite(Date.parse(receipt.date)));assert.ok(files.some(tape=>tape.id===receipt.music.id));}
  report.checks.push('actual parked playback creates two song-specific Bay Rest receipts and one factual place postcard');
  await page.evaluate(()=>{const a=window.__nightDrive;a.state.tape=false;a.audio.update(a.state);a.nightMemories.flush();});
  await page.reload();await ready();
  let wallet=await page.evaluate(()=>window.__nightDrive.audio.cassetteWallet());
  assert.equal(wallet.entries.filter(tape=>tape.source==='local').length,2);assert.equal(wallet.selectedId,files[1].id);
  assert.equal(await page.evaluate(()=>window.__nightDrive.state.tape),false);
  assert.equal((await page.evaluate(()=>window.__nightDrive.nightMemories.snapshot({limit:32}))).receipts.filter(record=>record.kind==='listening').length,2);
  await page.locator('#settle-in').click();
  await page.evaluate(id=>{const a=window.__nightDrive;return a.audio.selectCassette(id,a.state);},files[0].id);
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().mediaTime>.3);
  const audio=await page.evaluate(()=>window.__nightDrive.audio.diagnostics());
  assert.ok(audio.mediaDuration>11&&audio.mediaDuration<13);assert.equal(audio.routedThroughHeadUnit,true);assert.equal(audio.error,false);
  await page.evaluate(()=>{const a=window.__nightDrive;a.state.tape=false;a.audio.update(a.state);});
  report.checks.push('reload restores the cassette choice paused; its saved audio still decodes and plays through the real head unit');
  await page.evaluate(id=>{const a=window.__nightDrive;return a.audio.removeCassette(id,a.state);},files[0].id);
  wallet=await page.evaluate(()=>window.__nightDrive.audio.cassetteWallet());
  assert.equal(wallet.entries.some(tape=>tape.id===files[0].id),false);
  assert.ok((await page.evaluate(()=>window.__nightDrive.nightMemories.snapshot({limit:32}))).receipts.some(record=>record.music.id===files[0].id));
  report.checks.push('removing a browser-saved tape preserves the genuine places and songs written on old receipts');
  await page.evaluate(async id=>{const a=window.__nightDrive;await a.audio.selectCassette(id,a.state);await a.audio.selectCassette('night-demo',a.state);await a.audio.removeCassette(id,a.state);},files[1].id);
  assert.deepEqual(await page.evaluate(()=>{const a=window.__nightDrive;return{source:a.state.source,tapeIndex:a.state.tapeIndex,audible:a.audio.listeningState(a.state).audible};}),{source:'tape',tapeIndex:1,audible:true});
  report.checks.push('removing an unselected spare preserves the currently playing synth cassette');
  const keptChoice=await page.evaluate(async()=>{
    const a=window.__nightDrive,bytes=new Uint8Array(32044),view=new DataView(bytes.buffer),write=(at,text)=>{for(let i=0;i<text.length;i++)bytes[at+i]=text.charCodeAt(i);};
    write(0,'RIFF');view.setUint32(4,bytes.length-8,true);write(8,'WAVEfmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);write(36,'data');view.setUint32(40,32000,true);
    const file=new File([bytes],'Slow import.wav',{type:'audio/wav'}),read=file.arrayBuffer.bind(file);
    file.arrayBuffer=async()=>{await new Promise(resolve=>setTimeout(resolve,250));return read();};
    const pending=a.audio.importCassettes([file],a.state);
    await a.audio.selectCassette('night-demo',a.state);
    await pending;return a.audio.cassetteWallet().selectedId;
  });
  assert.equal(keptChoice,'night-demo');
  report.checks.push('an import finishing later cannot replace a newer cassette selection');
  const radioChoice=await page.evaluate(async encoded=>{
    const a=window.__nightDrive,bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),file=new File([bytes],'Radio can wait.wav',{type:'audio/wav'}),read=file.arrayBuffer.bind(file);
    file.arrayBuffer=async()=>{await new Promise(resolve=>setTimeout(resolve,250));return read();};
    const pending=a.audio.importCassettes([file],a.state);
    a.activate('band');await pending;return a.state.source;
  },wave(880).toString('base64'));
  assert.equal(radioChoice,'radio');
  report.checks.push('a radio choice made during a slow import remains the active source');
  const capacityContext=await browser.newContext(),capacityPage=await capacityContext.newPage();
  await capacityPage.goto(new URL('/launcher.html',base).href);
  const librarySource=await fs.readFile(new URL('../src/z31/cassetteLibrary.js',import.meta.url),'utf8');
  const race=await capacityPage.evaluate(async source=>{
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'})),{createCassetteLibrary}=await import(url);
    const one=createCassetteLibrary({maxSaved:1}),two=createCassetteLibrary({maxSaved:1});
    await Promise.all([one.ready,two.ready]);
    const entries=await Promise.all([one.add(new Blob(['first']),'First'),two.add(new Blob(['second']),'Second')]);
    const restored=createCassetteLibrary({maxSaved:1});await restored.ready;URL.revokeObjectURL(url);
    return{saved:entries.filter(entry=>entry.saved).length,restored:restored.snapshot().entries.length};
  },librarySource);
  assert.deepEqual(race,{saved:1,restored:1});await capacityContext.close();
  report.checks.push('independent wallet connections enforce the saved-file budget atomically without hiding a promised tape');
  assert.deepEqual(report.errors,[]);report.wallet=wallet;report.receipts=receipts;
}finally{
  await browser?.close();await fs.writeFile('evidence/cassette-wallet-audio.json',JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify(report,null,2));
