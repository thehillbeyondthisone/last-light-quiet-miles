import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
try{
  await page.goto('http://127.0.0.1:5196/');
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  const result=await page.evaluate(async()=>{
    const a=window.__nightDrive;await a.renderer.setAnimationLoop(null);
    const pointer=a.cockpit.car.getObjectByName('Anniversary representational acceleration needle');
    let face;
    a.cockpit.car.traverse(o=>{for(const m of (Array.isArray(o.material)?o.material:[o.material]).filter(Boolean)){const t=m.map;if(t?.image instanceof HTMLCanvasElement&&t.image.width===1024&&t.image.height===512)face=t;}});
    if(!pointer||!face)throw new Error('Auxiliary instrument assembly missing');
    const s={...a.state,ignition:true,steer:0};a.cockpit.update(s,.11,1);
    const faceVersion=face.version,rotations=[];
    for(const steer of [-.7,0,.7]){s.steer=steer;a.cockpit.update(s,.11,2);rotations.push(pointer.rotation.z);}
    const steeringVersion=face.version,litColor=pointer.material.color.toArray();
    s.ignition=false;a.cockpit.update(s,.11,3);const offVersion=face.version,offColor=pointer.material.color.toArray();
    a.cockpit.update(s,.11,4);
    return{dimensions:[face.image.width,face.image.height],mipmaps:face.generateMipmaps,faceVersion,steeringVersion,offVersion,stableOffVersion:face.version,rotations,litColor,offColor};
  });
  assert.deepEqual(result.dimensions,[1024,512]);assert.equal(result.mipmaps,true);
  checks.push('full-resolution auxiliary dial artwork retains mipmapped filtering');
  assert.ok(result.rotations[0]>0&&result.rotations[1]===0&&result.rotations[2]<0);
  assert.equal(result.faceVersion,result.steeringVersion);
  checks.push('steering visibly moves the needle without repainting or uploading dial faces');
  assert.ok(result.offVersion>result.steeringVersion);assert.equal(result.offVersion,result.stableOffVersion);assert.notDeepEqual(result.litColor,result.offColor);
  checks.push('ignition changes dial lighting once and unchanged lighting skips uploads');
  assert.deepEqual(errors,[]);
  await fs.writeFile('evidence/fidelity-auxiliary-instruments-tests.json',JSON.stringify({testedAt:new Date().toISOString(),checks,result,errors},null,2));
  console.log(JSON.stringify({checks,errors},null,2));
}finally{await browser.close();}
