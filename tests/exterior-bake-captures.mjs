// Matched captures of the car's exterior for the exterior bake: garage views (studio light, environment map) and the
// parked night drive from the driver's seat (bonnet, wing mirror).
//   node tests/exterior-bake-captures.mjs <tag> [--quest]   (NIGHT_DRIVE_URL defaults to http://127.0.0.1:5196/, serve.mjs over dist/)
// Writes evidence/exterior-bake/<tag>-<view>.png and <tag>.json. Same cameras for every tag, so take one set before
// the bake and one after.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';

const tag=process.argv[2]||'capture',quest=process.argv.includes('--quest');
const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const out='evidence/exterior-bake';await fs.mkdir(out,{recursive:true});
// Garage file axes: +Y up, -Z front, origin on the ground under the front axle centre; +X is the passenger side.
const GARAGE=[
  {name:'three-quarter',eye:[3.4,1.25,-2.9],target:[0,.5,.9]},
  {name:'front-wheel',eye:[1.95,.55,-.55],target:[.72,.32,0],fov:34},
  {name:'front-intake',eye:[.7,.62,-3.1],target:[0,.38,-.75],fov:36},
  {name:'bonnet',eye:[1.7,1.95,-1.9],target:[0,.72,-.15],fov:40},
  {name:'side-sill',eye:[3.2,.45,1.2],target:[.8,.35,1.2],fov:44},
  {name:'rear',eye:[-2.7,1.15,5.4],target:[0,.6,2.6]},
];
const DRIVE=[{name:'seat-bonnet',rot:[-.12,0],zoom:1.15},{name:'seat-mirror',rot:[-.12,.95],zoom:1.6}];
const report={tag,origin,quest,views:[],errors:[],consoleErrors:[]};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
try{
  const page=await browser.newPage({viewport:{width:1400,height:900}});
  page.on('pageerror',error=>report.errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')report.consoleErrors.push(message.text());});
  await page.goto(new URL('master.html?debug=1&lod=off',origin).href);
  await page.waitForFunction(()=>window.__z31Garage&&window.__z31Master?.meshes,null,{timeout:180000});
  await page.addStyleTag({content:'body>*:not(#view){display:none!important}'});
  for(const view of GARAGE){
    await page.evaluate(v=>window.__z31Garage.setCamera(v.eye,v.target,v.fov),view);
    await page.waitForTimeout(1200);
    const file=`${out}/${tag}-garage-${view.name}.png`;await page.screenshot({path:file});report.views.push({...view,file});console.log(file);
  }
  await page.close();
  const drive=await browser.newPage({viewport:{width:1400,height:900}});
  drive.on('pageerror',error=>report.errors.push(error.message));
  drive.on('console',message=>{if(message.type()==='error')report.consoleErrors.push(message.text());});
  await drive.goto(new URL('?scene=journey&car=master&debug=1'+(quest?'&quest=1':''),origin).href);
  await drive.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:300000});
  await drive.locator('#drive').click();await drive.waitForTimeout(500);
  await drive.evaluate(()=>{const a=window.__nightDrive;if(a.state.cruise)a.activate('cruise');a.activate('park');a.state.speed=0;a.state.rain=false;
    document.body.classList.add('ui-hidden');});
  await drive.waitForTimeout(3000);
  for(const view of DRIVE){
    await drive.evaluate(({rot,zoom})=>{const c=window.__nightDrive.camera;c.rotation.set(rot[0],rot[1],0,'YXZ');c.zoom=zoom;c.updateProjectionMatrix();},view);
    await drive.evaluate(()=>document.body.classList.add('ui-hidden'));await drive.waitForTimeout(900);
    const file=`${out}/${tag}-${view.name}${quest?'-quest':''}.png`;await drive.screenshot({path:file});report.views.push({...view,file});console.log(file);
  }
  report.memory=await drive.evaluate(()=>window.__nightDrive.renderer.info.memory);
}finally{
  await fs.writeFile(`${out}/${tag}${quest?'-quest':''}.json`,JSON.stringify(report,null,2));
  await browser.close();
}
console.log(JSON.stringify({errors:report.errors,consoleErrors:report.consoleErrors,memory:report.memory}));
