import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const baseline=process.argv.includes('--baseline');
const phase=baseline?'before':'after';
const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5214/';
const report={phase,checks:[],errors:[],requests:[]};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
page.on('pageerror',error=>report.errors.push(error.message));
page.on('response',response=>{if(response.status()>=400)report.requests.push({url:response.url(),status:response.status()});});
const check=name=>{report.checks.push(name);console.log(name);};
try{
  await page.goto(new URL('?scene=journey&car=master&debug=1',origin).href);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await page.locator('#drive').click();
  await page.evaluate(()=>{const a=window.__nightDrive;if(!a.state.ignition)a.activate('ignition');a.activate('park');a.state.mapLight=true;document.body.classList.add('ui-hidden');});
  await page.waitForTimeout(1200);
  await page.screenshot({path:`evidence/car-refinement-${phase}-driver.png`});
  await page.evaluate(()=>{window.__nightDrive.camera.rotation.set(-.20,.02,0,'YXZ');});
  await page.screenshot({path:`evidence/car-refinement-${phase}-gauges.png`});
  report.cockpit=await page.evaluate(()=>window.__nightDrive.cockpit.diagnostics());
  if(!baseline){
    const fitted=await page.evaluate(()=>{
      const a=window.__nightDrive,screen=a.cockpit.car.getObjectByName('CLUSTER_live_display_surface');
      return screen&&{vertices:screen.geometry.attributes.position.count,uv:!!screen.geometry.attributes.uv,
        interactive:screen.userData.masterInteractive,map:!!screen.material.map,source:screen.userData.basis,
        parent:screen.parent.name};
    });
    assert.ok(fitted,'The Blender-authored fitted display is used');
    assert.equal(fitted.parent,'CLUSTER_pivot');assert.ok(fitted.uv&&fitted.map&&fitted.interactive);
    report.display=fitted;check('Live instruments use the exported lens outline and authored UVs');
    assert.equal(report.cockpit.unwiredControls.length,0);
    assert.equal(Object.keys(report.cockpit.controlMotion).length,11);
    const set=async values=>{
      await page.evaluate(values=>Object.assign(window.__nightDrive.state,values),values);
      await page.waitForTimeout(850);
      return page.evaluate(()=>window.__nightDrive.cockpit.diagnostics().controlMotion);
    };
    const rest=await set({lights:0,windowDriver:false,window:false,doorL:false,doorR:false,bodyLevel:0,FM:87.9,band:'FM',locked:false,mirrorDim:false,mapLight:false});
    const moved=await set({lights:2,windowDriver:true,window:true,doorL:true,doorR:true,bodyLevel:1,FM:107.9,locked:true,mirrorDim:true,mapLight:true});
    for(const name of Object.keys(rest))assert.ok(Math.abs(moved[name]-rest[name])>.1,`${name} moves with its state`);
    const closed=await set({lights:0,windowDriver:false,window:false,doorL:false,doorR:false,bodyLevel:0,FM:87.9,locked:false,mirrorDim:false,mapLight:false});
    for(const name of Object.keys(rest))assert.ok(Math.abs(closed[name]-rest[name])<.003,`${name} returns to rest`);
    report.poses={rest,moved,closed};check('All eleven authored hinges/knobs move and restore without losing their click zones');
    // Click the modelled toggle through its actual screen-projected hit zone.
    const point=await page.evaluate(()=>{
      const a=window.__nightDrive;let hit;
      a.cockpit.car.traverse(o=>{if(o.name==='Click zone: windowDriver'&&o.parent.name==='CONSOLE_toggle_0')hit=o;});
      if(!hit)throw new Error('Missing console toggle hit target');
      const p=hit.getWorldPosition(a.camera.position.clone());
      a.camera.lookAt(p);a.camera.updateMatrixWorld(true);p.project(a.camera);
      return{x:(p.x+1)*innerWidth/2,y:(1-p.y)*innerHeight/2};
    });
    await page.screenshot({path:'evidence/car-refinement-after-console.png'});
    assert.ok(point.x>0&&point.x<1440&&point.y>0&&point.y<900,'Toggle is reachable after looking down');
    const before=await page.evaluate(()=>window.__nightDrive.state.windowDriver);
    await page.mouse.click(point.x,point.y);
    await page.waitForFunction(before=>window.__nightDrive.state.windowDriver!==before,before,{timeout:4000});
    check('The moving window toggle remains clickable from the seated camera');
    report.final=await page.evaluate(()=>window.__nightDrive.cockpit.diagnostics());
  }
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.requests,[]);
}catch(error){report.failure=error.stack;await page.screenshot({path:`evidence/car-refinement-${phase}-failure.png`}).catch(()=>{});throw error;}
finally{await fs.writeFile(`evidence/car-refinement-${phase}.json`,JSON.stringify(report,null,2));await browser.close();}
