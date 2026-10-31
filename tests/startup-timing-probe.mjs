import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const suffix=process.env.STARTUP_PROBE_SUFFIX||'after';
assert.match(suffix,/^[\w-]+$/);
const paths=process.env.STARTUP_PROBE_URLS?.split(',')||['?scene=east-port',''];
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
try{
for(const pathname of paths){
 const id=pathname.includes('east-port')?'east-port':pathname.includes('journey')?'journey':'upstream';
 const context=await browser.newContext({viewport:{width:1280,height:720}}),page=await context.newPage(),start=performance.now(),errors=[],failedRequests=[],canceledMedia=[];
 const mark=(name,data={})=>console.log(JSON.stringify({scene:id,name,ms:Math.round(performance.now()-start),...data}));
 page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});page.on('response',response=>{if(response.status()>=400)failedRequests.push({url:response.url(),status:response.status()});});page.on('requestfailed',request=>{const failure={url:request.url(),error:request.failure()?.errorText};if(request.resourceType()==='media'&&failure.error==='net::ERR_ABORTED')canceledMedia.push(failure);else failedRequests.push(failure);});
 await page.addInitScript(()=>{
  window.__glTimes=[];window.__long=[];
  const proto=WebGL2RenderingContext.prototype;
  for(const name of ['compileShader','linkProgram','getProgramParameter']){const original=proto[name];proto[name]=function(...args){const start=performance.now();try{return original.apply(this,args);}finally{const elapsed=performance.now()-start;if(elapsed>100)window.__glTimes.push({name,ms:Math.round(elapsed),at:Math.round(start),stack:new Error().stack});}};}
  new PerformanceObserver(list=>{for(const e of list.getEntries())window.__long.push({start:Math.round(e.startTime),ms:Math.round(e.duration)});}).observe({type:'longtask',buffered:true});
 });
 const cdp=await context.newCDPSession(page);await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:1000});await cdp.send('Profiler.start');
 let failure=null,readyMs=null;
 try{await page.goto('http://127.0.0.1:5196/'+pathname,{waitUntil:'domcontentloaded',timeout:90000});mark('domcontentloaded');await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:90000});readyMs=Math.round(performance.now()-start);mark('ready');}catch(error){failure=error.message;mark('failure',{error:failure});}
 const {profile}=await cdp.send('Profiler.stop');
 const nodes=new Map(profile.nodes.map(node=>[node.id,node])),totals=new Map();for(let i=0;i<(profile.samples||[]).length;i++){const node=nodes.get(profile.samples[i]),key=node.callFrame.functionName+' '+node.callFrame.url+':'+node.callFrame.lineNumber,total=totals.get(key)||{function:node.callFrame.functionName,url:node.callFrame.url,line:node.callFrame.lineNumber,ms:0};total.ms+=(profile.timeDeltas?.[i]||1000)/1000;totals.set(key,total);}
 const observation=await page.evaluate(()=>({time:performance.now(),long:window.__long,gl:window.__glTimes,ready:!!window.__nightDrive?.ready,calls:window.__nightDrive?.renderer.info.render.drawCalls,compile:window.__nightDrive?.asyncCompile.diagnostics(),startup:window.__nightDrive?.startup?.(),renderer:window.__nightDrive?.diagnostics().glRenderer}));
 await page.screenshot({path:`evidence/startup-${id}-${suffix}.png`});
 const result={scene:id,readyMs,failure,errors,failedRequests,canceledMedia,observation,hot:[...totals.values()].sort((a,b)=>b.ms-a.ms).slice(0,25)};
 await fs.writeFile(`evidence/startup-cpu-profile-${id}-${suffix}.json`,JSON.stringify(profile));await fs.writeFile(`evidence/startup-timing-${id}-${suffix}.json`,JSON.stringify(result,null,2));
 console.log(JSON.stringify({scene:id,readyMs,failure,errors,failedRequests,canceledMedia,compile:observation.compile,long:observation.long,glBlockingMs:observation.gl.reduce((sum,entry)=>sum+entry.ms,0),startup:observation.startup,hot:result.hot.slice(0,4)},null,2));
 assert.equal(failure,null);assert.deepEqual(errors,[]);assert.deepEqual(failedRequests,[]);assert.equal(observation.ready,true);assert.equal(observation.compile.pending,0);
 await context.close();
}
}finally{await browser.close();}
