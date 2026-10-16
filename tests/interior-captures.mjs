import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
const prefix=process.env.INTERIOR_CAPTURE||'interior-before';
const url=process.env.INTERIOR_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1920,height:1080}}),errors=[],captures=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
try{
  await page.goto(url);await page.waitForFunction(()=>window.__nightDrive?.ready,{timeout:120000});
  await page.keyboard.press('i');await page.keyboard.press('Tab');await page.waitForTimeout(3500);
  await page.screenshot({path:'evidence/'+prefix+'-driver.png'});captures.push({file:prefix+'-driver.png',lighting:'unchanged native app night lighting',camera:'default seated camera'});
  await page.goto(url+'?post=0');await page.waitForFunction(()=>window.__nightDrive?.ready,{timeout:120000});
  await page.keyboard.press('i');await page.keyboard.press('Tab');
  await page.evaluate(()=>{const a=window.__nightDrive,scene=a.rig.parent,light=scene.children.find(o=>o.isPointLight).clone();scene.traverse(o=>{if(o.isLight)o.intensity=o.isHemisphereLight?.45:0;});light.color.set(0xffffff);light.intensity=2.5;light.distance=4;light.position.set(-.55,1.7,.3);scene.add(light);scene.environmentIntensity=.40;a.state.rain=false;});
  await page.waitForTimeout(3000);
  await page.screenshot({path:'evidence/'+prefix+'-driver-neutral.png'});captures.push({file:prefix+'-driver-neutral.png',lighting:'capture-only neutral inspection light; post bypassed',camera:'default seated camera'});
  for(const view of [
    {name:'reference-angle',position:[-1.05,1.55,.55],target:[.18,.57,-.10],fov:68},
    {name:'cluster',position:[-.36,1.115,-.18],target:[-.36,.962,-.60],fov:67},
    {name:'console',position:[-.24,1.20,.20],target:[.205,.71,-.54],fov:48}
  ]){
    await page.evaluate(v=>{const a=window.__nightDrive;a.camera.position.set(...v.position);a.camera.up.set(0,1,0);a.camera.lookAt(...v.target);a.camera.fov=v.fov;a.camera.updateProjectionMatrix();},view);
    await page.waitForTimeout(700);await page.screenshot({path:'evidence/'+prefix+'-'+view.name+'.png'});captures.push({...view,file:prefix+'-'+view.name+'.png',lighting:'capture-only neutral inspection light; post bypassed'});
  }
  await fs.writeFile('evidence/'+prefix+'.json',JSON.stringify({capturedAt:new Date().toISOString(),captures,errors,diagnostics:await page.evaluate(()=>window.__nightDrive.diagnostics()),limitations:['Neutral reference-angle lighting is capture-only, not the night scene default.','Camera positions are visual approximations of the reference photograph, not recovered camera calibration.','Browser screenshots; no physical headset testing.']},null,2));
  console.log(JSON.stringify({prefix,captures:captures.map(c=>c.file),errors}));if(errors.length)throw new Error('Capture produced console errors');
}finally{await browser.close();}


