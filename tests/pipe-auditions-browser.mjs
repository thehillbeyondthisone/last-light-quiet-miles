import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[],results=[];
page.on('pageerror',e=>errors.push(e.message));
try{
 await page.goto('http://127.0.0.1:5196/?scene=journey&debug=1');
 await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
 await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().pipeAsset==='ready');
 await page.keyboard.press('b');
 for(const id of ['glass','historic','capped','painted','painted-1']){
  await page.selectOption('#pipe-model',id);
  await page.waitForFunction(id=>{const d=window.__nightDrive.cockpit.glovebox.diagnostics();return d.pipeAsset==='ready'&&d.pipeModel===id;},id,{timeout:45000});
  await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().hand==='pipe');
  await page.waitForTimeout(800);
  const result=await page.evaluate(()=>{const k=window.__nightDrive.cockpit.glovebox,m=k.nodes.pipe.children.find(c=>c.userData.pipeBounds);return {...k.diagnostics(),...m.userData};});
  const width=result.pipeBounds.max[0]-result.pipeBounds.min[0];assert.ok(Math.abs(width-.15)<.002,`${id} width ${width}`);
  for(const key of ['pipeBowl','pipeMouth'])assert.ok(result[key].every(Number.isFinite));
  assert.equal(result.pipeLit,false);assert.equal(result.hand,'pipe');
  await page.screenshot({path:`evidence/pipe-audition-${id}.png`});results.push(result);console.log(id,width,result.pipeBowl,result.pipeMouth);
 }
 // Switching rapidly must leave the last selection active.
 await page.evaluate(async()=>{const k=window.__nightDrive.cockpit.glovebox;await Promise.all([k.setPipeModel('historic'),k.setPipeModel('glass'),k.setPipeModel('capped')]);});
 assert.equal(await page.evaluate(()=>window.__nightDrive.cockpit.glovebox.diagnostics().pipeModel),'capped');
 await page.keyboard.press('q');
 await page.locator('[data-gb-action="gb.lighter"]').click();await page.keyboard.press('u');
 await page.locator('[data-gb-action="gb.pipe"]').click();await page.keyboard.press('u');
 await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().pipeLit);
 await page.evaluate(()=>window.__nightDrive.cockpit.glovebox.setPipeModel('painted-1'));
 assert.equal(await page.evaluate(()=>window.__nightDrive.cockpit.glovebox.diagnostics().pipeLit),false);
 assert.deepEqual(errors,[]);
}finally{await fs.writeFile('evidence/pipe-auditions.json',JSON.stringify({results,errors},null,2));await browser.close();}
