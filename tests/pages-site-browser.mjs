// Checks the public build (npm run build:pages) from a subfolder, as GitHub Pages serves it.
// PAGES_URL=https://… tests a live site instead.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';

const prefix='/last-light-quiet-miles/',root=path.resolve('dist-pages');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.wasm':'application/wasm','.wav':'audio/wav'};
let server,base=process.env.PAGES_URL;
if(!base){
  server=http.createServer(async(req,res)=>{
    const {pathname}=new URL(req.url,'http://x'),file=path.resolve(root,'.'+path.posix.sep+decodeURIComponent(pathname.slice(prefix.length))||'.');
    try{
      if(!pathname.startsWith(prefix)||!file.startsWith(root))throw new Error('outside site');
      const target=pathname.endsWith('/')?path.join(file,'index.html'):file,body=await fs.readFile(target);
      res.writeHead(200,{'Content-Type':types[path.extname(target)]||'application/octet-stream'});res.end(body);
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  base=`http://127.0.0.1:${server.address().port}${prefix}`;
}
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const problems=[];
async function open(name,run){
  const context=await browser.newContext({viewport:{width:1280,height:720}}),page=await context.newPage();
  page.on('pageerror',error=>problems.push(`${name}: ${error.message}`));
  page.on('response',response=>{if(response.status()>=400&&!response.url().endsWith('/favicon.ico'))problems.push(`${name}: ${response.status()} ${response.url()}`);});
  try{await run(page);console.log('ok',name);}
  catch(error){problems.push(`${name}: ${error.message.split('\n')[0]}`);}
  finally{await page.screenshot({path:`evidence/pages-${name}.png`}).catch(()=>{});await context.close();}
}
const ready=page=>page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
const drive=(name,query,check)=>()=>open(name,async page=>{
  await page.goto(base+query);await ready(page);await page.getByRole('button',{name:'Start night drive'}).first().click();
  await page.waitForFunction(()=>window.__nightDrive.state.speed>5,null,{timeout:60000});await page.waitForTimeout(1500);
  if(check)assert.ok(await page.evaluate(check),name+' scene');
});
const jobs=[
  ()=>open('launcher',async page=>{
    await page.goto(base);await page.waitForURL(/launcher\.html$/);await page.waitForTimeout(800);
    assert.equal(await page.locator('[data-preset="nsane"],[data-preset="upstream"]').count(),0);
    assert.equal(await page.locator('.garage').isVisible(),false);
    const credits=await page.locator('footer a:visible').evaluateAll(links=>links.map(link=>link.href));assert.equal(credits.length,4);
    for(const url of credits)assert.equal((await page.request.get(url)).status(),200,url);
    await page.locator('[data-preset="yokohama"]').click();await page.waitForTimeout(500);
    assert.equal(await page.locator('#launch-shops').evaluate(link=>link.href),new URL('?scene=yokohama&car=master&start=kaigan-dori',base).href);
    await page.locator('[data-preset="coast"]').click();await page.locator('#launch-drive').click();
    await ready(page);assert.equal(await page.evaluate(()=>window.__nightDrive.cockpit.master),true);
    await page.locator('#settle-in').click();
    await page.evaluate(()=>window.__nightDrive.activate('tape'));await page.waitForTimeout(1500);
    assert.match(await page.locator('#tape-name').textContent(),/synth/i);
  }),
  drive('yokohama','?scene=yokohama&car=master&start=international-bridge',()=>window.__nightDrive.road.isYokohama),
  drive('east-port','?scene=east-port&car=original',()=>window.__nightDrive.road.isEastPort),
  drive('old-alley-link','?scene=upstream&car=master',()=>window.__nightDrive.road.isJourney),
  ()=>open('car',async page=>{await page.goto(base+'master.html');await page.waitForFunction(()=>window.__z31Master,null,{timeout:120000});}),
];
await Promise.all([0,1].map(async()=>{while(jobs.length)await jobs.shift()();}));
await browser.close();server?.close();
assert.deepEqual(problems,[]);
