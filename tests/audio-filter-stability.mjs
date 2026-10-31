// A running drive must keep producing finite output without repairing its
// context, including when coastal ambience fades in.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const url=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/?drive=nsane';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}});
const result={url,samples:[],errors:[],filterWarnings:[],limits:['Vivaldi failure was reproduced in the normal desktop profile; this automated signal check runs Chrome.']};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('console',message=>{if(/BiquadFilterNode|unstable filter/i.test(message.text()))result.filterWarnings.push(message.text());});
await page.addInitScript(()=>{
  window.__filterProbe={outputs:[]};
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(destination,...args){const result=connect.call(this,destination,...args);
    if(destination===this.context.destination){const tap=this.context.createAnalyser();tap.fftSize=2048;connect.call(this,tap);__filterProbe.outputs.push(tap);}return result;};
});
try{
  await page.goto(url);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await page.locator('#drive').click();
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().mediaTime>.5);
  console.log('Checking 45 seconds of uninterrupted driving output.');
  for(let i=0;i<45;i++){
    await page.waitForTimeout(1000);
    result.samples.push(await page.evaluate(()=>{
      const app=window.__nightDrive;return{at:performance.now(),speed:app.state.speed,audio:app.audio.diagnostics(),
        rms:__filterProbe.outputs.map(tap=>{const data=new Float32Array(tap.fftSize);tap.getFloatTimeDomainData(data);return Math.sqrt(data.reduce((sum,value)=>sum+value*value,0)/data.length);})};
    }));
    if((i+1)%15===0)console.log(`Output is active at ${result.samples.at(-1).audio.mediaTime.toFixed(1)} s.`);
  }
  assert.deepEqual(result.filterWarnings,[]);
  assert.deepEqual(result.errors,[]);
  for(const sample of result.samples){
    assert.equal(sample.audio.context,'running');assert.equal(sample.audio.mediaPaused,false);
    assert.ok(sample.rms.length&&sample.rms.every(value=>Number.isFinite(value)&&value>1e-5),'The shared speaker mix must remain finite and audible');
    assert.equal(sample.audio.recovery.attempts,result.samples[0].audio.recovery.attempts,'Continuous output must not depend on context recovery');
  }
  assert.ok(result.samples.at(-1).audio.mediaTime-result.samples[0].audio.mediaTime>40);
  result.summary={seconds:(result.samples.at(-1).at-result.samples[0].at)/1000,
    minimumRms:Math.min(...result.samples.flatMap(sample=>sample.rms)),filterWarnings:0,
    recoveryDuringDrive:result.samples.at(-1).audio.recovery.attempts-result.samples[0].audio.recovery.attempts};
  console.log(JSON.stringify(result.summary));
}catch(error){result.failure=error.message;throw error;
}finally{await fs.writeFile('evidence/audio-filter-stability.json',JSON.stringify(result,null,2));await browser.close();}
