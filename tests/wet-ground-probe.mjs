import {chromium} from 'playwright-core';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}}),messages=[];
page.on('pageerror',e=>messages.push(e.message));page.on('console',m=>{if(['warning','error'].includes(m.type()))messages.push(m.text());});
try {
 await page.goto('http://127.0.0.1:5196/');await page.waitForFunction(()=>window.__nightDrive?.ready);await page.keyboard.press('Tab');
 await page.evaluate(()=>{const m=window.__nightDrive.atmosphere.ground.material;m.colorNode=null;m.color.set(0x447787);m.needsUpdate=true;});await page.waitForTimeout(2000);await page.screenshot({path:'evidence/ground-probe-color.png'});
 await page.evaluate(()=>{const m=window.__nightDrive.atmosphere.ground.material;m.normalNode=null;m.needsUpdate=true;});await page.waitForTimeout(2000);await page.screenshot({path:'evidence/ground-probe-normal.png'});
 console.log(JSON.stringify({messages,diag:await page.evaluate(()=>window.__nightDrive.diagnostics())},null,2));
} finally {await browser.close();}
