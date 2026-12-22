import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const car=process.argv.includes('--original')?'original':'master';
  await page.goto('http://127.0.0.1:5196/?drive=nsane&car='+car);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await page.locator('#settle-in').click();
  await page.waitForTimeout(4000);
  for(let i=0;i<2;i++){
    assert.equal(await page.evaluate(()=>window.__nightDrive.cockpit.glovebox.items.map.group.visible),false);
    if(i)await page.mouse.move(700,22);
    await page.evaluate(()=>{
      const a=window.__nightDrive;
      window.openTrace={frames:[],base:a.asyncCompile.diagnostics().variants.length};
      const t=window.openTrace;
      let last=performance.now();
      function frame(){
        const now=performance.now();
        t.frames.push(now-last);last=now;
        if(!t.done)requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
    if(i)await page.locator('#glovebox-toggle').click();
    else await page.keyboard.press('b');
    await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().door>1.8);
    await page.waitForTimeout(1500);
    console.log(await page.evaluate(()=>{
      const t=window.openTrace;t.done=true;
      const frames=[...t.frames].sort((a,b)=>a-b);
      return {frames:frames.length,worst:Math.round(frames.at(-1)),p95:Math.round(frames[Math.floor(frames.length*.95)]),
        links:window.__nightDrive.asyncCompile.diagnostics().variants.slice(t.base).map(v=>v.object)};
    }));
    await page.locator('[data-gb-action="gb.map"]').click();
    await page.keyboard.press('u');
    await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().mapOpen>.8);
    await page.keyboard.press('q');
    await page.waitForFunction(()=>!window.__nightDrive.cockpit.glovebox.diagnostics().hand);
    await page.keyboard.press('b');
    await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().door<.01);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
