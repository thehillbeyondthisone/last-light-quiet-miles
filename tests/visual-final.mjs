import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const suffix=process.env.VISUAL_FINAL_SUFFIX||'';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1920,height:1080}}),errors=[],warnings=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()==='warning')warnings.push(m.text());});
try {
 const response=await page.goto('http://127.0.0.1:5196/');assert.equal(response.status(),200);
 await page.waitForFunction(()=>window.__nightDrive?.ready);await page.keyboard.press('i');await page.keyboard.press('Tab');await page.waitForTimeout(6500);
 const desktop=await page.evaluate(()=>window.__nightDrive.diagnostics());
 await page.screenshot({path:'evidence/visual-after'+suffix+'.png'});checks.push('corrected original-city desktop capture with ignition, wet pavement, bloom and grade');
 await page.setViewportSize({width:1280,height:720});await page.goto('http://127.0.0.1:5196/?xrtest=1');await page.waitForFunction(()=>window.__nightDrive?.ready);
 await page.getByRole('button',{name:'Enter VR',exact:true}).click();await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>50);await page.waitForTimeout(3500);
 const stereo=await page.evaluate(()=>window.__nightDrive.diagnostics());assert.equal(stereo.xr.views,2);assert.ok(stereo.atmosphere.reflectionUpdates.every(n=>n>0));
 await page.screenshot({path:'evidence/emulated-stereo-final'+suffix+'.png'});
 const captures=await page.evaluate(()=>window.__nightDrive.atmosphere.readReflectionSnapshot());assert.equal(captures.length,2);
 for(const c of captures){assert.ok(c.width>1&&c.height>1);assert.ok(c.pixels.every(Number.isFinite));assert.ok(c.pixels.some((v,i)=>i%4!==3&&v>.2));}
 const projectionDifference=captures[0].projection.reduce((s,v,i)=>s+Math.abs(v-captures[1].projection[i]),0);assert.ok(projectionDifference>.001);
 let pixelDifference=0;for(let i=0;i<Math.min(captures[0].pixels.length,captures[1].pixels.length);i++)pixelDifference+=Math.abs(captures[0].pixels[i]-captures[1].pixels[i]);pixelDifference/=captures[0].pixels.length;assert.ok(pixelDifference>.0001);
 checks.push('two nonempty finite GPU reflection targets, distinct eye projection matrices and distinct rendered images');
 await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);
 await page.locator('#quality').selectOption('low');await page.getByRole('button',{name:'Enter VR',exact:true}).click();await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>50);await page.waitForTimeout(3500);
 const lowStereo=await page.evaluate(()=>window.__nightDrive.diagnostics());assert.equal(lowStereo.atmosphere.reflectionActive,false);checks.push('reduced-effects stereo profile disables reflection passes');
 assert.deepEqual(errors,[]);assert.deepEqual(warnings,[]);
 const result={testedAt:new Date().toISOString(),url:'http://127.0.0.1:5196/',checks,desktop,stereo,lowStereo,reflectionTargets:captures.map(c=>({width:c.width,height:c.height,projection:c.projection,maximumColor:c.pixels.reduce((m,v,i)=>i%4===3?m:Math.max(m,v),0)})),projectionDifference,pixelMeanAbsoluteDifference:pixelDifference,errors,warnings,limitations:['Desktop 1920x1080 and IWER stereo 1280x720 measurements; no native headset timing or Steam Link latency measured.','Emulated stereo uses the explicitly gated framebuffer adapter.','Finite original alley preview has no driving collision or extended route.']};
 await fs.writeFile('evidence/visual-final-tests'+suffix+'.json',JSON.stringify(result,null,2));console.log(JSON.stringify({checks,desktop:desktop.frameMs,stereo:stereo.frameMs,lowStereo:lowStereo.frameMs,projectionDifference,pixelMeanAbsoluteDifference:pixelDifference,errors,warnings},null,2));
}catch(e){await page.screenshot({path:'evidence/visual-final-failure.png'}).catch(()=>{});console.error(JSON.stringify({checks,errors,warnings}));throw e;}finally{await browser.close();}
