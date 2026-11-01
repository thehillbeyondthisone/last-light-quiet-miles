import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[],result={errors};
page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
try{
  await page.goto(new URL('?scene=upstream&debug=1',origin).href);
  for(let attempt=0;attempt<18;attempt++){
    try{await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:10000});break;}
    catch(error){
      console.log('Startup',await page.evaluate(()=>({stage:document.querySelector('#startup-status')?.textContent,preload:window.__dmtPreload?.diagnostics()})));
      if(attempt===17)throw error;
    }
  }
  result.preload=await page.evaluate(()=>window.__nightDrive.dmtPreload.diagnostics());
  assert.equal(result.preload.status,'ready');
  const rain=async amount=>{
    await page.evaluate(amount=>{
      const input=document.querySelector('#debug-rainAmount');input.value=amount;input.dispatchEvent(new Event('input',{bubbles:true}));
    },amount);
    await page.waitForTimeout(300);
    return page.evaluate(()=>{const a=window.__nightDrive;return {amount:a.state.rainAmount,intensity:a.state.weatherIntensity,
      count:a.atmosphere.rain.params.count,enabled:a.atmosphere.rain.params.enabled,
      saved:JSON.parse(localStorage.getItem('z31.vibeSettings.v1')||'{}').rainAmount};});
  };
  result.heavy=await rain(100);result.drizzle=await rain(25);result.off=await rain(0);
  assert.equal(result.heavy.amount,1);assert.equal(result.drizzle.amount,.25);
  assert.ok(result.heavy.count>result.drizzle.count*3&&result.drizzle.count>0);
  assert.equal(result.off.count,0);assert.equal(result.off.enabled,false);assert.equal(result.off.intensity,0);assert.equal(result.off.saved,0);
  result.restored=await rain(100);assert.ok(result.restored.count>0);assert.equal(result.restored.enabled,true);
  await page.evaluate(()=>{const a=window.__nightDrive;a.settings.set('dmtAudio',false);document.body.classList.add('ui-hidden');});
  await page.waitForFunction(()=>window.__nightDrive.asyncCompile.pending===0);
  await page.keyboard.press('g');await page.waitForTimeout(650);
  result.opening=await page.evaluate(()=>window.__nightDrive.echoCity.visionJourney.diagnostics());
  assert.ok(result.opening.amount>.45&&result.opening.finish>.7,'the opening must be vivid before one second');
  await page.screenshot({path:'evidence/dmt-opening-driver.png'});
  assert.deepEqual(errors,[]);console.log(JSON.stringify(result));
}catch(error){result.error=error.stack;await page.screenshot({path:'evidence/experience-settings-failure.png'}).catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/experience-settings-tests.json',JSON.stringify(result,null,2));await browser.close();}
