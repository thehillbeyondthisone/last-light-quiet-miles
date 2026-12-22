import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createNightDriveServer} from '../serve.mjs';

// A deployed build can be checked with NIGHT_DRIVE_URL. Otherwise use the local
// production server, exercising Vite's emitted entry and static assets together.
let server, browser;
const errors=[],failedRequests=[],checks=[];
try {
  let base=process.env.NIGHT_DRIVE_URL;
  if(!base){
    server=createNightDriveServer({root:process.cwd()});
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    base=`http://127.0.0.1:${server.address().port}`;
  }
  base=new URL(base).origin;
  let executablePath;
  for(const candidate of [process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].filter(Boolean)){
    try{await fs.access(candidate);executablePath=candidate;break;}catch{}
  }
  if(!executablePath)throw new Error('Set CHROME_PATH to an installed browser.');
  browser=await chromium.launch({executablePath,headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
  const page=await browser.newPage({viewport:{width:1440,height:1080}});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('requestfailed',request=>failedRequests.push({url:request.url(),error:request.failure()?.errorText}));
  await page.goto(`${base}/drive-atlas.html`);
  await page.getByRole('button',{name:'All roads · same scale',exact:true}).waitFor();
  await page.locator('.map-image').evaluate(image=>image.decode());
  await page.screenshot({path:'evidence/drive-atlas-desktop.png',fullPage:true});
  const manifestResponse=await page.request.get(`${base}/atlas/manifest.json`);
  assert.ok(manifestResponse.ok());
  const manifest=await manifestResponse.json();
  assert.equal(manifest.maps.length,4);
  for(const map of manifest.maps){
    const asset=await page.request.get(`${base}${map.image}`);assert.ok(asset.ok(),map.image);
    const svg=await asset.text();assert.match(svg,/<svg /);assert.doesNotMatch(svg,/NaN|Infinity|undefined/);
    assert.match(svg,/<title /);assert.match(svg,/<desc /);assert.match(svg,/>\d+ m<\/text>/);
    await page.getByRole('button',{name:map.title,exact:true}).click();
    assert.equal(await page.locator('button[aria-pressed="true"]').count(),1);
    assert.equal(await page.locator('.map-details h2').textContent(),map.title);
    assert.equal(await page.locator('.drive-link').getAttribute('href'),map.href);
    assert.equal(new URL(page.url()).hash,`#${map.id}`);
    await page.locator('.map-image').evaluate(image=>image.decode());
  }
  checks.push('all four maps load, have finite SVG coordinates and correct drive links');
  await page.keyboard.press('Tab');
  await page.getByRole('button',{name:'Midnight Coast',exact:true}).focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.map-details h2').textContent(),'Midnight Coast');
  await page.getByText('Map notes & sources',{exact:true}).click();
  assert.ok(await page.locator('.map-notes').getAttribute('open')!==null);
  checks.push('keyboard map selection and source disclosure work');
  await page.reload();await page.locator('.map-image').evaluate(image=>image.decode());
  assert.equal(await page.locator('.map-details h2').textContent(),'Midnight Coast');
  checks.push('deep links preserve the selected map');
  for(const width of [320,390,768]){
    await page.setViewportSize({width,height:844});
    for(const name of ['All roads · same scale','Yokohama Waterfront','East Port']){
      await page.getByRole('button',{name,exact:true}).click();
      await page.locator('.map-image').evaluate(image=>image.decode());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`overflow at ${width}px on ${name}`);
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Midnight Coast',exact:true}).click();
  await page.locator('.map-image').evaluate(image=>image.decode());
  await page.screenshot({path:'evidence/drive-atlas-mobile.png',fullPage:true});
  checks.push('320, 390 and 768 pixel layouts remain within the viewport');
  const missingData=await browser.newPage();
  await missingData.route('**/atlas/manifest.json',route=>route.fulfill({status:503,body:'Unavailable'}));
  await missingData.goto(`${base}/drive-atlas.html`);
  await missingData.getByRole('alert').getByRole('heading',{name:'The maps could not load.'}).waitFor();
  assert.equal(await missingData.getByRole('link',{name:'Return to garage ↗'}).getAttribute('href'),'/launcher.html');
  await missingData.close();
  const missingImage=await browser.newPage();
  await missingImage.route('**/atlas/overview.svg',route=>route.fulfill({status:404,body:'Missing'}));
  await missingImage.goto(`${base}/drive-atlas.html`);
  await missingImage.getByRole('alert').filter({hasText:'This map image could not load.'}).waitFor();
  await missingImage.getByRole('button',{name:'East Port',exact:true}).click();
  await missingImage.locator('.map-image').evaluate(image=>image.decode());
  assert.equal(await missingImage.locator('.map-image').isVisible(),true);
  await missingImage.close();
  checks.push('missing data and images show recovery messages; another map remains selectable');
  const overviewResponse=await page.request.get(`${base}${manifest.overview}`);
  assert.ok(overviewResponse.ok());
  const overview=await overviewResponse.text();
  assert.equal((overview.match(/>250 m<\/text>/g)||[]).length,4,'overview has the same 250 m scale in all four panels');
  assert.doesNotMatch(overview,/NaN|Infinity|undefined/);
  const exportPage=await browser.newPage({viewport:{width:1772,height:1720},deviceScaleFactor:1});
  await exportPage.goto(`${base}${manifest.overview}`);
  await exportPage.screenshot({path:'evidence/drive-atlas-overview.png'});
  checks.push('same-scale overview exports at its native 1772 × 1720 size');
  assert.deepEqual(errors,[]);assert.deepEqual(failedRequests,[]);
} finally {
  await browser?.close();
  if(server)await new Promise(resolve=>server.close(resolve));
  await fs.writeFile('evidence/drive-atlas-tests.json',JSON.stringify({checks,errors,failedRequests},null,2)+'\n');
}
console.log(JSON.stringify({checks,errors,failedRequests},null,2));
