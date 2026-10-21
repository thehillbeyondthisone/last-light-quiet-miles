// Headset session recorder (?log=1) end to end in IWER emulated stereo: frames and events reach
// serve.mjs, chunks survive periodic and session-end saves, and tests/quest-session-report.mjs
// summarises them. Run against the loopback server (fresh build). Removes its own emulated log.
import {chromium} from 'playwright-core';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const run=(fn,arg)=>page.evaluate(fn,arg);
const ok=(condition,name)=>{assert.ok(condition,name);checks.push(name);};
// Puts the right controller on the wheel rim at `angle`, `out` metres outside it.
const place=(angle,out=0)=>run(([angle,out])=>{const a=window.__nightDrive,d=window.__xrDevice,w=a.cockpit.wheel,V=a.camera.position.constructor,r=.19+out,p=w.parent.localToWorld(w.position.clone().add(new V(Math.cos(angle)*r,Math.sin(angle)*r,0).applyAxisAngle(new V(1,0,0),w.rotation.x)));a.rig.worldToLocal(p);d.controllers.right.position.set(d.position.x+p.x,d.position.y+p.y,d.position.z+p.z);},[angle,out]);
const button=(id,value)=>run(([id,value])=>window.__xrDevice.controllers.right.updateButtonValue(id,value),[id,value]);
let logFile=null;
try{
  await page.goto('http://127.0.0.1:5196/?xrtest=1&log=1');await page.waitForFunction(()=>window.__nightDrive?.ready,{timeout:120000});await page.waitForTimeout(800);
  const readout=await page.waitForFunction(()=>document.querySelector('#perf').textContent.includes('fps')&&document.querySelector('#perf').textContent,null,{timeout:20000}).then(h=>h.jsonValue());
  ok(readout.endsWith('· LOG'),`readout shows the log is on (${readout})`);
  const id=await run(()=>window.__nightDrive.sessionLog.id);logFile=`evidence/quest3-sessions/${id}.ndjson`;
  await run(()=>{window.__nightDrive.activate('ignition');window.__nightDrive.activate('bodysonic');});
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>120,null,{timeout:120000});
  // A grab on the rim, a turn, a release; then a reach that misses; then a marker.
  await place(Math.PI*.15);await page.waitForTimeout(150);await button('squeeze',1);await page.waitForTimeout(150);
  await place(Math.PI*.05);await page.waitForTimeout(300);await button('squeeze',0);await page.waitForTimeout(150);
  await place(Math.PI*.15,.3);await page.waitForTimeout(150);await button('squeeze',1);await page.waitForTimeout(150);await button('squeeze',0);
  await button('thumbstick',1);await page.waitForTimeout(150);await button('thumbstick',0);
  // Drive so moving frames exist (XR entry parks the car, so cruise starts only now), then stay
  // past one periodic save. Cruise may end against a queued traffic car; that is the game's.
  await run(()=>window.__nightDrive.activate('cruise'));await page.waitForTimeout(3000);
  ok((await run(()=>window.__nightDrive.state.travel))>5,'car moves under cruise');
  await page.waitForTimeout(19000);
  const before=await run(()=>window.__nightDrive.sessionLog.diagnostics());ok(!before.uploadFailed,'chunks reach the loopback server');
  await run(()=>window.__nightDrive.renderer.xr.getSession().end());await page.waitForTimeout(1500);
  const lines=(await fs.readFile(logFile,'utf8')).trim().split('\n').map(l=>JSON.parse(l)),chunks=lines.filter(l=>l.type==='chunk');
  ok(lines[0].type==='header'&&lines[0].columns.includes('interval'),'log starts with a header');
  ok(chunks.some(c=>c.reason==='periodic')&&chunks.at(-1).reason==='sessionEnd','periodic and session-end chunks are saved in order');
  const frames=chunks.reduce((n,c)=>n+c.frames.t.length,0);ok(frames>600&&chunks.every(c=>lines[0].columns.every(k=>c.frames[k].length===c.frames.t.length)),`${frames} frames, all columns aligned`);
  const types=new Set(chunks.flatMap(c=>c.events.map(e=>e.type)));
  for(const t of ['sessionStart','grab','release','grabMiss','marker','control','sessionEnd'])ok(types.has(t),`event recorded: ${t}`);
  ok(chunks.flatMap(c=>c.events).find(e=>e.type==='grabMiss').fromRim>.2,'a missed grab records its distance from the rim');
  // The report.
  // A short entry window, since this run lasts well under the 30 s default.
  const out=execFileSync(process.execPath,['tests/quest-session-report.mjs',logFile,'--entry=3'],{encoding:'utf8'});
  const report=JSON.parse(await fs.readFile(logFile.replace('.ndjson','-report.json'),'utf8'));
  ok(out.includes('## Frame timing')&&report.timing['All steady frames'].frames>0&&report.timing.Moving.frames>0,'report has steady and moving frame timing');
  ok(report.entry.length===1&&report.entry[0].frames>0,'report separates the entry window');
  ok(report.steering.grabs===1&&report.steering.misses===1&&report.steering.releases===1,'report counts the grab, miss and release');
  ok(report.markers.length===1&&report.markers[0].hand==='right','report lists the marker');
  ok(report.haptics.counters&&report.haptics.counters.sent+report.haptics.counters.noActuator>0,'haptic pulses are counted');
  ok(report.head.upCm.p50!=null,'report gives the head position against the seated eye point');
  ok(errors.length===0,'no console or page errors');
  const result={recordedAt:new Date().toISOString(),note:'Headless Chrome, IWER emulated Quest 3 stereo. Checks the recorder and report pipeline, not headset performance.',checks,frames,session:report.session,haptics:report.haptics,errors};
  await fs.writeFile('evidence/session-log-tests.json',JSON.stringify(result,null,1));
  console.log(`${checks.length} checks passed`);
}finally{
  await browser.close();
  if(logFile&&!process.env.KEEP_LOG)for(const f of [logFile,logFile.replace('.ndjson','-report.json'),logFile.replace('.ndjson','-report.md')])await fs.rm(f,{force:true});
  if(errors.length)console.error(errors);
}
