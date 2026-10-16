import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1920,height:1080}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
try {
  await page.goto(process.env.VISUAL_URL||'http://127.0.0.1:5196/');
  await page.waitForFunction(()=>window.__nightDrive?.ready,{timeout:120000});
  await page.waitForTimeout(2500);
  await page.keyboard.press('Tab');
  await page.screenshot({path:`evidence/${process.env.VISUAL_NAME||'visual-before'}.png`});
  await fs.writeFile(`evidence/${process.env.VISUAL_NAME||'visual-before'}.json`,JSON.stringify({errors,diagnostics:await page.evaluate(()=>window.__nightDrive.diagnostics())},null,2));
  console.log(JSON.stringify({errors,screenshot:`evidence/${process.env.VISUAL_NAME||'visual-before'}.png`}));
} finally {await browser.close();}
