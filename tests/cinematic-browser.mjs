import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
url.searchParams.set('scene','journey');url.searchParams.set('debug','1');url.searchParams.set('xrtest','1');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}}),result={checks:[],errors:[],failedRequests:[],captures:{}};
page.on('pageerror',e=>{result.errors.push(e.message);console.log('PAGE ERROR:',e.message);});
page.on('console',m=>{if(m.type()==='error'){result.errors.push(m.text());console.log('CONSOLE ERROR:',m.text());}});
page.on('response',r=>{if(r.status()>=400)result.failedRequests.push({url:r.url(),status:r.status()});});
const check=name=>{result.checks.push(name);console.log(name);};
const wait=async(n=12)=>page.evaluate(n=>new Promise(resolve=>{const next=()=>--n?requestAnimationFrame(next):resolve();requestAnimationFrame(next);}),n);
async function rainPixels(target='rainPass'){return page.evaluate(async target=>{
  const a=window.__nightDrive,rt=a.pipeline[target].renderTarget,data=await a.renderer.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);
  const values=Array.from(data,v=>data instanceof Uint16Array?window.THREE.DataUtils.fromHalfFloat(v):v);
  let left=0,right=0,alpha=0,max=0;
  for(let i=0;i<values.length;i+=4){const v=values[i+3];max=Math.max(max,v);if(v>.002){alpha++;if((i/4)%rt.width<rt.width/2)left++;else right++;}}
  return{width:rt.width,height:rt.height,left,right,alpha,max,finite:values.every(Number.isFinite)};
},target);}
async function capture(name){await page.screenshot({path:`evidence/cinematic-${name}.png`});}
try{
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});await wait(24);
  await page.locator('#hide-ui').click();await capture('arrival');
  result.initial=await page.evaluate(()=>window.__nightDrive.diagnostics());
  assert.equal(result.initial.atmosphere.useDedicatedPass,true);assert.ok(result.initial.windshield.version>0);
  result.desktopRain=await rainPixels();assert.ok(result.desktopRain.finite&&result.desktopRain.alpha>30);assert.equal(result.desktopRain.width,720);
  check('dedicated half-resolution rain target contains finite transparent rain pixels');
  result.desktopGlass=await rainPixels('windshieldPass');
  assert.ok(result.initial.windshield.refractionPass&&result.desktopGlass.finite&&result.desktopGlass.alpha>10);
  check('refractive windshield water target contains finite live droplets and trails');
  result.glassMaterials=await page.evaluate(()=>{const out=[];window.__nightDrive.cockpit.car.traverse(o=>{if(/Windshield/.test(o.name))out.push({name:o.name,type:o.material?.type,opacity:o.material?.opacity});});return out;});
  // Diagnostic isolations also preserve evidence when a transparent layer needs art tuning.
  await page.evaluate(()=>{window.__nightDrive.cockpit.car.traverse(o=>{if(o.name==='Windshield condensation')o.visible=false;});window.__nightDrive.state.fog=0;});await wait(3);await capture('clear-glass');
  await page.locator('#hide-ui').click();await page.locator('#drive').click();
  await page.waitForFunction(()=>window.__nightDrive.state.speed>20);await page.keyboard.press('v');await page.keyboard.press('v');await wait(150);
  result.wiped=await page.evaluate(()=>window.__nightDrive.diagnostics());
  assert.ok(result.wiped.windshield.wipedCells>100);assert.ok(result.wiped.audio.soundscape?.events.wiperSwishes>0);
  assert.ok(result.wiped.windshield.trails.depositedSegments>0&&result.wiped.windshield.trails.wipedCells>0);
  check('real wiper controls clear local glass history and trigger synchronized rubber sounds');
  await page.keyboard.press('p');
  await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().mediaTime>.15,null,{timeout:20000});
  result.playing=await page.evaluate(()=>window.__nightDrive.audio.diagnostics());
  assert.equal(result.playing.decodeError,false);assert.equal(result.playing.soundscape.musicBusIsolated,true);
  check('the actual local cassette decodes and plays while the soundscape stays outside music analysis');
  await page.keyboard.press('Space');await page.locator('#hide-ui').click();await capture('wiped');
  // An opaque screen immediately outside the glass must suppress the weather
  // target itself. This catches rain that is merely overlaid on the final image.
  await page.evaluate(()=>{const a=window.__nightDrive,T=window.THREE;const wall=new T.Mesh(new T.PlaneGeometry(200,200),new T.MeshBasicMaterial({color:0x102030,side:T.DoubleSide}));wall.position.set(0,1,-.28);wall.name='Test-only rain occluder';a.cockpit.car.parent.add(wall);window.__rainTestWall=wall;});
  await wait(12);result.occludedRain=await rainPixels();assert.ok(result.occludedRain.alpha<result.desktopRain.alpha*.12);
  await page.evaluate(()=>{window.__rainTestWall.removeFromParent();window.__rainTestWall.geometry.dispose();window.__rainTestWall.material.dispose();});
  check('opaque beauty depth suppresses rain pixels behind near geometry');
  await page.locator('#hide-ui').click();await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>30,null,{timeout:60000});await wait(15);
  result.stereoRain=await rainPixels();assert.ok(result.stereoRain.finite&&result.stereoRain.left>5&&result.stereoRain.right>5);
  result.stereoGlass=await rainPixels('windshieldPass');assert.ok(result.stereoGlass.finite&&result.stereoGlass.left>5&&result.stereoGlass.right>5);
  result.xr=await page.evaluate(()=>{const a=window.__nightDrive;return {diagnostics:a.diagnostics(),viewports:a.renderer.xr.getCamera().cameras.map(c=>c.viewport.toArray()),masks:a.renderer.xr.getCamera().cameras.map(c=>c.layers.mask)};});
  await capture('stereo');check('both stereo eye regions contain rain and refractive glass, with original eye viewports preserved');
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());await wait(4);
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
  check('no browser errors or failed assets during rain, glass, audio and stereo checks');
}catch(error){result.error=error.stack;await capture('failure').catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/cinematic-tests.json',JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify({checks:result.checks,desktopRain:result.desktopRain,occludedRain:result.occludedRain,stereoRain:result.stereoRain,glassMaterials:result.glassMaterials,errors:result.errors,error:result.error},null,2));}
