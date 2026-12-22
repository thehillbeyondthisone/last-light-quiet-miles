// Matched-camera captures of the rebuilt cabin for texture before/after comparisons.
//   node tests/cabin-texture-captures.mjs <tag>        (NIGHT_DRIVE_URL defaults to http://127.0.0.1:5214/)
// Same scene, parked state, night lighting and camera rotations for every tag. Writes evidence/cabin-bake/<tag>-<view>.png
// and evidence/cabin-bake/<tag>.json (draw calls, triangles, texture count/memory estimate, baked materials).
// --moving adds door/glovebox/T-top/visor views out of their rest pose; --quest loads the Quest profile (?quest=1).
// --verify checks every runtime baked zone, map UV/color-space/dimensions, browser errors and (with --moving) folio clearance.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const tag=process.argv[2]||'capture';
const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5214/';
const out='evidence/cabin-bake';
await fs.mkdir(out,{recursive:true});
// Camera rotations in the seated rig ('YXZ'): yaw left is +y. zoom narrows the field of view (inspection only).
const VIEWS=[
  {name:'seat',rot:null,zoom:1},
  {name:'wheel',rot:[-.42,0],zoom:2.2},
  {name:'dash-centre',rot:[-.38,-.55],zoom:1.7},
  {name:'console',rot:[-.85,-.55],zoom:1.5},
  {name:'door-driver',rot:[-.38,1.25],zoom:1.3},
  {name:'door-passenger',rot:[-.30,-1.15],zoom:1.1},
  {name:'seat-passenger',rot:[-.55,-1.75],zoom:1.1},
  {name:'rear-cabin',rot:[-.25,3.0],zoom:1},
  {name:'footwell',rot:[-1.05,.05],zoom:1.2},
  {name:'headliner',rot:[.75,.2],zoom:1},
];
const verify=process.argv.includes('--verify'),quest=process.argv.includes('--quest');
const report={tag,origin,views:[],errors:[],consoleErrors:[],requestFailures:[]};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1600,height:1000}});
page.on('pageerror',error=>report.errors.push(error.message));
page.on('console',message=>{if(/\[renderer\]/.test(message.text()))report.renderer=message.text();if(message.type()==='error')report.consoleErrors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)report.requestFailures.push({url:response.url(),status:response.status()});});
try{
  await page.goto(new URL('?scene=journey&car=master&debug=1'+(process.argv.includes('--quest')?'&quest=1':''),origin).href);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:300000});
  await page.locator('#drive').click();
  await page.waitForTimeout(500);
  // Hold the car still at the route start so every capture sees the same street lighting.
  await page.evaluate(()=>{const a=window.__nightDrive;if(a.state.cruise)a.activate('cruise');a.activate('park');a.state.speed=0;});
  await page.waitForTimeout(2500);
  report.state=await page.evaluate(()=>({gear:window.__nightDrive.state.gear,speed:window.__nightDrive.state.speed,travel:window.__nightDrive.state.travel}));
  await page.evaluate(()=>{document.body.classList.add('ui-hidden');window.__capRest=window.__nightDrive.camera.rotation.toArray();});
  for(const view of VIEWS){
    await page.evaluate(({rot,zoom})=>{const c=window.__nightDrive.camera;c.rotation.fromArray(window.__capRest);if(rot)c.rotation.set(rot[0],rot[1],0,'YXZ');c.zoom=zoom;c.updateProjectionMatrix();},view);
    await page.waitForTimeout(900);
    // drawCalls is the per-frame figure the game's HUD shows; take the median over 20 frames.
    const stats=await page.evaluate(async()=>{const r=window.__nightDrive.renderer.info.render,c=[],t=[];
      for(let i=0;i<20;i++){await new Promise(ok=>requestAnimationFrame(ok));c.push(r.drawCalls);t.push(r.triangles);}
      const med=a=>a.sort((x,y)=>x-y)[a.length>>1];return{drawCalls:med(c),triangles:med(t)};});
    const file=`${out}/${tag}-${view.name}.png`;
    await page.screenshot({path:file});
    report.views.push({...view,file,...stats});
    console.log(view.name,stats);
  }
  if(process.argv.includes('--moving')){
    // Moving parts out of their rest pose: their own AO must travel with them and leave no shadow behind.
    await page.evaluate(()=>{const a=window.__nightDrive;for(const id of ['doorR','ttopL','visorL'])a.activate(id);});
    await page.keyboard.press('b');
    await page.waitForTimeout(1500);
    for(const view of [{name:'moving-door-passenger',rot:[-.30,-1.15],zoom:1.1},{name:'moving-glovebox',rot:[-.45,-.75],zoom:1.4},{name:'moving-roof',rot:[.75,.35],zoom:1}]){
      await page.evaluate(({rot,zoom})=>{const c=window.__nightDrive.camera;c.rotation.set(rot[0],rot[1],0,'YXZ');c.zoom=zoom;c.updateProjectionMatrix();},view);
      await page.waitForTimeout(900);
      await page.screenshot({path:`${out}/${tag}-${view.name}.png`});
    }
    report.movingState=await page.evaluate(()=>{const s=window.__nightDrive.state;return{doorR:s.doorR,ttopL:s.ttopL,visorL:s.visorL,glovebox:s.glovebox};});
    report.folioClearance=await page.evaluate(()=>{
      const car=window.__nightDrive.cockpit.car,hinge=car.getObjectByName('Passenger listening folio / shared hinge'),folio=car.getObjectByName('MilkDrop / passenger listening folio');
      if(!hinge||!folio)return null;
      const center=car.worldToLocal(folio.getWorldPosition(car.position.clone()));
      return{angle:hinge.rotation.x,center:center.toArray(),hinge:hinge.position.toArray()};
    });
    if(verify){
      assert.ok(report.folioClearance,'The listening folio has a clearance hinge');
      assert.ok(report.folioClearance.angle< -1.3,'The lifted printed face points up into the cabin');
      assert.ok(report.folioClearance.center[2]>report.folioClearance.hinge[2]+.1,'The folio clears the dash towards the driver');
      await page.evaluate(()=>window.__nightDrive.activate('glovebox'));
      await page.waitForFunction(()=>{
        const a=window.__nightDrive,hinge=a.cockpit.car.getObjectByName('Passenger listening folio / shared hinge');
        return a.cockpit.glovebox.doorAmount()<.02&&Math.abs(hinge.rotation.x)<.01;
      },null,{timeout:10000});
      report.folioRestored=true;
    }
  }
  report.textureScale=await page.evaluate(()=>window.__nightDrive.cockpit.diagnostics?.().materials?.textureScale);
  report.materials=await page.evaluate(()=>{
    const scene=window.__nightDrive.rig.parent,mats=new Set(),tex=new Map();
    scene.traverse(o=>{if(!o.isMesh)return;for(const m of (Array.isArray(o.material)?o.material:[o.material])){if(!m||!/^Z31 /.test(m.name))continue;mats.add(m);
      for(const k of ['map','normalMap','aoMap','roughnessMap','metalnessMap'])if(m[k]?.image)tex.set(m[k].source?.uuid||m[k].uuid,m[k].image);}});
    // The seat crease slope map lives in a node (not a material slot); count it from the cockpit's diagnostics.
    const crease=window.__nightDrive.cockpit.diagnostics?.().materials?.seatCreases;
    if(crease?.size)tex.set('seat crease slope',{width:crease.size,height:crease.size});
    let bytes=0;for(const img of tex.values())bytes+=(img.width||0)*(img.height||0)*4*4/3;
    return{z31Materials:mats.size,bakedMaterials:[...mats].filter(m=>/ · /.test(m.name)).length,textureImages:tex.size,
      textureMB:Math.round(bytes/1048576),sizes:[...tex.values()].map(i=>`${i.width}x${i.height}`).sort(),seatCreases:crease,
      creaseMaterials:[...mats].filter(m=>m.userData?.seatCrease).map(m=>m.name)};
  });
  report.memory=await page.evaluate(()=>window.__nightDrive.renderer.info.memory);
  if(verify){
    report.audit=await page.evaluate(()=>{
      const cockpit=window.__nightDrive.cockpit,materials=new Set(),images=new Map(),zones={},issues=[];
      const slots=['map','normalMap','roughnessMap','metalnessMap','aoMap'];
      cockpit.car.traverse(mesh=>{
        if(!mesh.isMesh)return;
        for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
          const suffix=material.name.split(' · ')[1];if(!suffix)continue;
          const zone=suffix==='baked'?'driver':suffix;
          if(!materials.has(material)){materials.add(material);zones[zone]=(zones[zone]||0)+1;}
          for(const slot of slots){
            const texture=material[slot];if(!texture)continue;
            const attribute=texture.channel?'uv'+texture.channel:'uv';
            if(!mesh.geometry.attributes[attribute])issues.push({mesh:mesh.name,slot,missing:attribute});
            if(texture.colorSpace!==(slot==='map'?'srgb':''))issues.push({material:material.name,slot,colorSpace:texture.colorSpace});
            if(slot==='normalMap'&&texture.channel!==0)issues.push({material:material.name,slot,channel:texture.channel});
            if(slot!=='normalMap'&&texture.channel!==1)issues.push({material:material.name,slot,channel:texture.channel});
            images.set(texture.source.uuid,{width:texture.image.width,height:texture.image.height});
          }
          // Exterior keeps roughness/metallic as factors: base-colour multiplier and occlusion only.
          for(const slot of zone==='exterior'?['map','aoMap']:['map','roughnessMap','metalnessMap','aoMap'])if(!material[slot])issues.push({material:material.name,missingSlot:slot});
          if(zone==='exterior'&&(material.roughnessMap||material.metalnessMap))issues.push({material:material.name,unexpected:'roughness/metalness map'});
        }
      });
      return{zones,images:[...images.values()],issues,capabilities:cockpit.diagnostics().capabilities,diagnostics:cockpit.diagnostics()};
    });
    for(const zone of ['driver','dash','console','doors','seats','shell','exterior'])assert.ok(report.audit.zones[zone]>0,`Missing runtime baked zone: ${zone}`);
    assert.deepEqual(report.audit.issues,[],'Runtime maps retain their UV channels and color spaces after batching');
    // Six cabin zones (base colour + ORM), ten grain tiles, the exterior zone (base colour + ORM).
    assert.equal(report.audit.images.length,24);
    const dimensions=[...new Set(report.audit.images.map(image=>image.width))].sort((a,b)=>a-b);
    assert.deepEqual(dimensions,quest?[256,512]:[512,1024]);
    assert.ok(report.audit.images.every(image=>image.width===image.height));
    if(quest)assert.equal(report.textureScale.images,24,'Each reduced texture source is resized exactly once');
    // 24 baked/grain images in material slots plus the seat crease slope map (25 images in report.materials).
    assert.equal(report.materials.seatCreases?.materials,1,'Seats-zone seat leather carries the crease normal');
    assert.equal(report.materials.seatCreases.size,quest?256:512);
    assert.equal(report.materials.textureImages,25);
    assert.ok(report.materials.creaseMaterials.length>=1&&report.materials.creaseMaterials.every(name=>name==='Z31 seat leather · seats'));
    assert.deepEqual(report.errors,[]);assert.deepEqual(report.consoleErrors,[]);assert.deepEqual(report.requestFailures,[]);
    console.log('Verified seven runtime baked zones (six cabin + exterior), all texture channels/color spaces, 24 slot image sizes plus the seat crease map, and clean browser output');
  }
}catch(error){report.failure=error.stack;throw error;}
finally{
  await fs.writeFile(`${out}/${tag}.json`,JSON.stringify(report,null,2));
  await browser.close();
}
console.log(JSON.stringify({renderer:report.renderer,materials:report.materials,errors:report.errors}));
