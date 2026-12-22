import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {FOLDED_ROUTE, sampleFoldedRoute} from './foldedRoute.js';

const directory=path.dirname(fileURLToPath(import.meta.url));
const cycle=FOLDED_ROUTE.driveCycleLength;
const report={url:'http://127.0.0.1:5198/experiments/bronze-fractal/',scope:'Headless desktop WebGPU and mobile viewport checks of the actual curled carrier, full car clearance, tire/floor contact, and recursive camera continuity. Frame intervals do not certify GPU headroom or Quest hardware.',checks:[],errors:[],collisions:[],measurements:[],stages:[]};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:900}});
function watch(target,label){target.on('pageerror',e=>report.errors.push({label,type:'pageerror',message:e.message}));target.on('console',m=>{if(m.type()==='error')report.errors.push({label,type:'console',message:m.text()});});}
watch(page,'desktop');
function check(name,passed,details){report.checks.push({name,passed:Boolean(passed),details});assert.ok(passed,`${name}: ${JSON.stringify(details)}`);}
async function ready(target){await target.goto(report.url);await target.waitForFunction(()=>window.__bronzeTest?.ready&&window.__bronzeTest.diagnostics().support,null,{timeout:120000});await target.evaluate(()=>{const a=window.__bronzeTest;a.setMotion(false);a.setCruise(false);});}
const uToFraction=u=>-Math.log2(1-.5*u);
async function inspect(target,input){return target.evaluate(({travel,time=24,lateral=0,heading=0})=>{
 const app=window.__bronzeTest,T=app.math;
 app.setMotion(false);app.setCruise(false);app.setPose(lateral,18-travel);app.setHeading(heading);app.setTime(time);app.scene.updateMatrixWorld(true);
 const inverseCar=app.rig.matrixWorld.clone().invert(),body=new T.Box3(new T.Vector3(-.95,.15,-3),new T.Vector3(.95,2.1,2));
 const local=new T.Matrix4(),combined=new T.Matrix4(),instance=new T.Matrix4(),box=new T.Box3(),triangle=new T.Triangle();
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),closest=new T.Vector3();
 const contacts=[[-.68,0,-1.4],[.68,0,-1.4],[-.68,0,1.15],[.68,0,1.15]].map(p=>({point:new T.Vector3(...p),distance:Infinity,gap:Infinity}));
 const floor=[];for(const x of [-.86,0,.86])for(const z of [-2.4,-1.4,0,1.15,1.9])floor.push({point:new T.Vector3(x,.065,z),distance:Infinity,gap:Infinity});
 const hits=[];let triangles=0,boxes=0;
 const visible=mesh=>{for(let n=mesh;n;n=n.parent)if(!n.visible)return false;return true;};
 for(const mesh of app.collisionSurfaces()){
  if(!visible(mesh))continue;
  const g=mesh.geometry,p=g?.getAttribute('position');if(!p)continue;if(!g.boundingBox)g.computeBoundingBox();local.multiplyMatrices(inverseCar,mesh.matrixWorld);
  const gpu=mesh.userData.gpuLocalBounds;
  if(gpu){
   const envelope=new T.Box3(new T.Vector3(...gpu.min),new T.Vector3(...gpu.max));box.copy(envelope).applyMatrix4(local);if(!box.intersectsBox(body))continue;boxes++;
   const verts=[];for(const z of [envelope.min.z,envelope.max.z])for(const y of [envelope.min.y,envelope.max.y])for(const x of [envelope.min.x,envelope.max.x])verts.push(new T.Vector3(x,y,z).applyMatrix4(local));
   const faces=[[0,1,3],[0,3,2],[4,6,7],[4,7,5],[0,4,5],[0,5,1],[2,3,7],[2,7,6],[0,2,6],[0,6,4],[1,5,7],[1,7,3]];
   let intersects=envelope.containsPoint(body.getCenter(a).applyMatrix4(local.clone().invert()));
   for(const face of faces){triangle.set(verts[face[0]],verts[face[1]],verts[face[2]]);if(body.intersectsTriangle(triangle)){intersects=true;break;}}
   if(intersects)hits.push({mesh:mesh.name,kind:'GPU oriented envelope',bounds:[box.min.toArray(),box.max.toArray()]});continue;
  }
  const count=mesh.isInstancedMesh?mesh.count:1;
  for(let inst=0;inst<count;inst++){
   if(mesh.isInstancedMesh){mesh.getMatrixAt(inst,instance);combined.multiplyMatrices(local,instance);}else combined.copy(local);
   box.copy(g.boundingBox).applyMatrix4(combined);if(!box.intersectsBox(body.clone().expandByScalar(.2)))continue;
   const indices=g.index,n=indices?indices.count:p.count;
   for(let i=0;i<n;i+=3){
    a.fromBufferAttribute(p,indices?indices.getX(i):i).applyMatrix4(combined);b.fromBufferAttribute(p,indices?indices.getX(i+1):i+1).applyMatrix4(combined);c.fromBufferAttribute(p,indices?indices.getX(i+2):i+2).applyMatrix4(combined);triangles++;triangle.set(a,b,c);
    if(mesh.userData.collisionRole==='drive-surface'){
     const minX=Math.min(a.x,b.x,c.x),maxX=Math.max(a.x,b.x,c.x),minZ=Math.min(a.z,b.z,c.z),maxZ=Math.max(a.z,b.z,c.z);
     for(const contact of [...contacts,...floor]){
      if(contact.point.x<minX-.15||contact.point.x>maxX+.15||contact.point.z<minZ-.15||contact.point.z>maxZ+.15)continue;
      triangle.closestPointToPoint(contact.point,closest);const distance=closest.distanceTo(contact.point);if(distance<contact.distance){contact.distance=distance;contact.gap=contact.point.y-closest.y;}
     }
    }
    if(body.intersectsTriangle(triangle)){hits.push({mesh:mesh.name,kind:'rendered triangle',triangle:i/3,vertices:[a.toArray(),b.toArray(),c.toArray()]});break;}
   }
  }
 }
 const d=app.diagnostics(),up=new T.Vector3(0,1,0).applyQuaternion(app.rig.quaternion);
 return {input:{travel,time,lateral,heading},pose:d.renderPosition,quaternion:d.quaternion,depth:d.recursion.depth,u:d.recursion.u,up:up.toArray(),support:d.support,collision:d.collision,
  triangles,boxes,hits,contacts:contacts.map(x=>({distance:x.distance,gap:x.gap})),floor:floor.map(x=>({distance:x.distance,gap:x.gap})),state:{speed:d.speed,time:d.worldTime,lateral:d.lateral}};
 },input);}
async function projectionSnapshot(travel){return page.evaluate(travel=>{
 const app=window.__bronzeTest,T=app.math;app.setTravel(travel);app.scene.updateMatrixWorld(true);app.camera.updateMatrixWorld(true);
 return app.collisionSurfaces().filter(m=>m.userData.collisionRole==='drive-surface').map(mesh=>{
  let n=mesh;while(n&&!n.userData.recursionCopy)n=n.parent;const p=mesh.geometry.attributes.position;
  const points=[Math.floor(p.count*.22),Math.floor(p.count*.5),Math.floor(p.count*.78)].map(index=>{const world=new T.Vector3().fromBufferAttribute(p,index).applyMatrix4(mesh.matrixWorld);const view=world.clone().applyMatrix4(app.camera.matrixWorldInverse);return {viewZ:view.z,ndc:world.project(app.camera).toArray()};});
  return {depth:n.userData.recursionCopy.logicalDepth,points};
 });},travel);}
let failure;
try{
 await ready(page);let d=await page.evaluate(()=>window.__bronzeTest.diagnostics());check('WebGPU exposes physical road support',/WebGPU/.test(d.backend)&&d.support&&d.recursion.u>=0,{backend:d.backend,cycle:d.recursion.cycleLength});
 const inputs=[];
 for(const time of [2,18,60])for(let i=0;i<=40;i++)inputs.push({time,travel:cycle*uToFraction(i/40)});
 for(const time of [2,24])for(const u of [0,.15,.3,.45,.6,.75,.9,1])for(const side of [-1,1])inputs.push({time,travel:cycle*uToFraction(u),lateral:side*100,heading:-side*.3});
 for(const f of [-1.000001,-.000001,.999999,1.000001,3.000001])inputs.push({time:24,travel:cycle*f});
 for(const input of inputs){const sample=await inspect(page,input);report.collisions.push(sample);assert.equal(sample.hits.length,0,`Full car clips the curled highway: ${JSON.stringify(sample)}`);
  const sup=sample.support;const min=sup.minimumWheelGap??sup.minWheelGap,max=sup.maximumWheelGap??sup.maxWheelGap,floor=sup.minimumFloorGap??sup.minFloorGap;
  assert.ok(min>=-.00001&&max<=.065,`Analytic tire contact failed: ${JSON.stringify(sample)}`);assert.ok(floor>=.0079,`Analytic body floor clearance failed: ${JSON.stringify(sample)}`);
  assert.ok(sample.contacts.every(p=>Number.isFinite(p.distance)&&p.distance<=.07&&p.gap>=-.001),`Tire is not planted above actual triangles: ${JSON.stringify(sample)}`);
  assert.ok(sample.floor.every(p=>Number.isFinite(p.distance)&&p.gap>=.006),`Actual tessellated road clips the body floor: ${JSON.stringify(sample)}`);
 }
 check('Full car clears actual road triangles and GPU fractals across floor, walls, ceiling, edges, reverse and joins',true,{samples:report.collisions.length,triangles:report.collisions.reduce((n,s)=>n+s.triangles,0)});
 check('All four virtual tires stay planted above the tessellated pavement',true,{maximumActualTireGap:Math.max(...report.collisions.flatMap(s=>s.contacts.map(c=>c.distance))),minimumActualTireGap:Math.min(...report.collisions.flatMap(s=>s.contacts.map(c=>c.gap)))});
 const ceiling=report.collisions.reduce((best,s)=>s.up[1]<best.up[1]?s:best,report.collisions[0]);const wall=report.collisions.reduce((best,s)=>Math.abs(s.up[1])<Math.abs(best.up[1])?s:best,report.collisions[0]);
 check('Car physically reaches walls and ceiling with road-aligned orientation',ceiling.up[1]<-.8&&Math.abs(wall.up[1])<.2,{ceiling:{u:ceiling.u,up:ceiling.up},wall:{u:wall.u,up:wall.up}});
 const joins=await page.evaluate(()=>{const app=window.__bronzeTest,T=app.math;app.scene.updateMatrixWorld(true);const roads=app.collisionSurfaces().filter(m=>m.userData.collisionRole==='drive-surface').map(m=>{let n=m;while(n&&!n.userData.recursionCopy)n=n.parent;const p=m.geometry.attributes.position;return {depth:n.userData.recursionCopy.logicalDepth,entry:m.userData.entryEdgeIndices.map(i=>new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).toArray()),exit:m.userData.exitEdgeIndices.map(i=>new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).toArray())};}).sort((a,b)=>a.depth-b.depth);return roads.slice(0,-1).map((p,i)=>({depth:p.depth,gaps:p.exit.map((edge,j)=>Math.hypot(...edge.map((v,k)=>v-roads[i+1].entry[j][k])))}));});report.joins=joins;check('Actual curled pavement edges meet each smaller highway without a seam',joins.length>=4&&joins.every(j=>j.gaps.every(g=>g<.001)),joins);
 await page.evaluate(()=>{const app=window.__bronzeTest;app.setPose(0,18);app.setHeading(0);app.setTime(24);});const before=await projectionSnapshot(cycle-.00001),after=await projectionSnapshot(cycle+.00001);const deltas=[];
 for(const copy of before){const next=after.find(p=>p.depth===copy.depth);if(!next)continue;copy.points.forEach((p,i)=>{const q=next.points[i];if(p.viewZ<-.2&&q.viewZ<-.2&&p.ndc.every(Number.isFinite)&&q.ndc.every(Number.isFinite)&&Math.max(Math.abs(p.ndc[0]),Math.abs(p.ndc[1]))<20)deltas.push(Math.hypot(p.ndc[0]-q.ndc[0],p.ndc[1]-q.ndc[1]));});}
 report.projectionDeltas=deltas;check('Camera image remains continuous while world coordinates rebase into the child',deltas.length>=3&&Math.max(...deltas)<.005,{count:deltas.length,max:Math.max(...deltas)});

 const dimensions=await page.evaluate(()=>window.__bronzeTest.diagnostics().lattice);
 check('Dense swelling fractal architecture surrounds every recursive loop',dimensions.coverageStations===16&&dimensions.sideWalls===320&&dimensions.crowns===160&&dimensions.instances>=14000&&dimensions.instances<=15000&&dimensions.animatedGroups===480,dimensions);
 const enclosure=await page.evaluate(()=>window.__bronzeTest.diagnostics().enclosure);
 check('Original Menger structures fold around the car while retaining their recursive cavities',enclosure.active&&enclosure.cells>=2000&&enclosure.chunks>=5&&enclosure.cellsPerChunk===400&&enclosure.nearBodyCells>5&&enclosure.curlRadians>Math.PI*1.5&&enclosure.preservesCavities&&!enclosure.tubes&&enclosure.draws===1&&enclosure.extraPasses===0,enclosure);
 check('The actual route corkscrews sideways while reaching the ceiling',Math.max(...report.collisions.map(s=>Math.abs(s.up[0])))>.5&&Math.max(...report.collisions.map(s=>Math.abs(s.pose[0])))>20&&ceiling.up[1]<-.8,{maximumSidewaysUp:Math.max(...report.collisions.map(s=>Math.abs(s.up[0]))),axis:FOLDED_ROUTE.corkscrewAxis});
 async function environmentSnapshot(travel){return page.evaluate(travel=>{
  const app=window.__bronzeTest,T=app.math;app.setTravel(travel);app.scene.updateMatrixWorld(true);app.camera.updateMatrixWorld(true);
  return app.collisionSurfaces().filter(mesh=>mesh.userData.gpuLocalBounds).map(mesh=>{
   let node=mesh;while(node&&!node.userData.recursionCopy)node=node.parent;
   const panel=mesh.parent.userData.fractalPanel;
   const world=new T.Vector3().applyMatrix4(mesh.matrixWorld);
   return {key:[node.userData.recursionCopy.logicalDepth,panel.station,panel.side].join(':'),count:mesh.count,view:world.applyMatrix4(app.camera.matrixWorldInverse).toArray()};
  });
 },travel);}
 const wallsBefore=await environmentSnapshot(cycle-.00001),wallsAfter=await environmentSnapshot(cycle+.00001);
 const stablePanels=wallsBefore.flatMap(before=>{const after=wallsAfter.find(panel=>panel.key===before.key);return after?[{key:before.key,delta:Math.hypot(...before.view.map((value,i)=>value-after.view[i])),sameDetail:before.count===after.count}]:[];});
 report.fractalContinuity=stablePanels;
 check('Surrounding fractal walls keep their coverage and detail through a recursive join',stablePanels.length===432&&stablePanels.every(panel=>panel.delta<.01&&panel.sameDetail),{matchingPanels:stablePanels.length,maximumCameraSpaceDelta:Math.max(...stablePanels.map(panel=>panel.delta)),changedDetails:stablePanels.filter(panel=>!panel.sameDetail)});
 const drive=await page.evaluate(cycle=>{const app=window.__bronzeTest;app.reset();app.setMotion(false);app.setCruise(false);app.setTime(42);let count=0,finite=true;while(app.diagnostics().travel<cycle*3.15&&count<6000){app.debugStep(.05,{throttle:1,steer:0});const d=app.diagnostics();finite&&=[...d.renderPosition,...d.quaternion,d.speed,d.worldTime].every(Number.isFinite);count++;}return {final:app.diagnostics(),count,finite};},cycle);report.drive=drive;check('Driving follows more than three complete physical loops without resetting',drive.finite&&drive.final.travel>cycle*3.1&&drive.final.worldTime===42&&drive.final.speed>10,{travel:drive.final.travel,speed:drive.final.speed,time:drive.final.worldTime,count:drive.count});
 const reverse=await page.evaluate(cycle=>{const app=window.__bronzeTest;app.setPose(0,18);app.setTime(43);app.setMotion(false);let count=0;while(app.diagnostics().travel>-cycle*1.15&&count<6000){app.debugStep(.05,{throttle:-1,steer:0});count++;}return {final:app.diagnostics(),count};},cycle);report.reverse=reverse;check('Reverse follows the same planted route through negative recursion',reverse.final.travel<-cycle*1.1&&reverse.final.speed<-1&&reverse.final.worldTime===43,{travel:reverse.final.travel,speed:reverse.final.speed,time:reverse.final.worldTime});
 await page.evaluate(()=>{const app=window.__bronzeTest;app.reset();app.setCruise(false);app.setMotion(false);document.activeElement?.blur();});await page.keyboard.down('KeyW');await page.keyboard.down('KeyA');await page.waitForFunction(()=>{const d=window.__bronzeTest.diagnostics();return d.travel>1.5&&d.heading>0;},null,{timeout:15000});await page.keyboard.up('KeyW');await page.keyboard.up('KeyA');check('Keyboard controls drive and steer on the curved carrier',true,null);
 await page.evaluate(()=>{const app=window.__bronzeTest;app.setPose(0,18);app.setHeading(0);app.setMotion(true);});await page.locator('#motion').click();const frozen=await page.evaluate(()=>window.__bronzeTest.diagnostics().worldTime);await page.waitForTimeout(180);check('Freeze pauses the architectural clock',await page.evaluate(t=>!window.__bronzeTest.diagnostics().motion&&window.__bronzeTest.diagnostics().worldTime===t,frozen),null);await page.locator('#motion').click();await page.waitForTimeout(120);check('Resume restarts the architectural clock',await page.evaluate(t=>window.__bronzeTest.diagnostics().worldTime>t,frozen),null);
 const stages=[{name:'corkscrew-road',u:.08},{name:'corkscrew-wall',u:wall.u},{name:'corkscrew-ceiling',u:ceiling.u}];
 for(const stage of stages){await page.evaluate(({travel})=>{const a=window.__bronzeTest;a.setMode(3);a.setMotion(false);a.setPose(0,18-travel);a.setHeading(0);a.setTime(24);a.stats.reset();},{travel:cycle*uToFraction(stage.u)});await page.waitForFunction(()=>(window.__bronzeTest.stats.summary()?.sampleCount||0)>=90,null,{timeout:30000});await page.screenshot({path:path.join(directory,`${stage.name}.png`)});report.stages.push({...stage,diagnostics:await page.evaluate(()=>window.__bronzeTest.diagnostics())});}
 for(const mode of [3,2]){await page.evaluate(mode=>{const app=window.__bronzeTest;app.setMode(mode);app.setMotion(true);},mode);await page.waitForTimeout(400);await page.evaluate(()=>window.__bronzeTest.stats.reset());await page.waitForTimeout(3000);const d=await page.evaluate(()=>window.__bronzeTest.diagnostics());report.measurements.push({mode,stats:d.stats});check(`Detail ${mode} renders bounded geometry and frame samples`,d.instances>0&&d.instances<20000&&d.stats.sampleCount>=10&&Number.isFinite(d.stats.median),{instances:d.instances,stats:d.stats});}
 await page.locator('#mode').selectOption('0');check('Off removes recursive solids',await page.evaluate(()=>window.__bronzeTest.collisionSurfaces().length===0),null);
 const ctx=await browser.newContext({viewport:{width:375,height:812},deviceScaleFactor:3,isMobile:true,hasTouch:true});const mobile=await ctx.newPage();watch(mobile,'mobile');await ready(mobile);const mobileSample=await inspect(mobile,{travel:cycle*uToFraction(.6),lateral:100,heading:-.3,time:24});report.mobileSample=mobileSample;check('Mobile curved road clears the full steered car and supports its tires',!mobileSample.hits.length&&mobileSample.contacts.every(c=>c.gap>=-.001&&c.distance<.07),mobileSample);
 const md=await mobile.evaluate(()=>({d:window.__bronzeTest.diagnostics(),dpr:window.__bronzeTest.renderer.getPixelRatio(),shadows:window.__bronzeTest.renderer.shadowMap.enabled,width:innerWidth,docWidth:document.documentElement.scrollWidth,controls:[...document.querySelectorAll('aside,button,select')].map(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right};})}));report.mobile=md;check('Mobile uses Light, DPR1, no shadows and controls inside its viewport',md.d.mode===2&&md.dpr===1&&!md.shadows&&md.docWidth<=md.width&&md.controls.every(c=>c.left>=0&&c.right<=md.width+1),md);await mobile.screenshot({path:path.join(directory,'corkscrew-mobile.png')});await ctx.close();
 check('No browser or WebGPU shader errors',report.errors.length===0,report.errors);report.passed=true;
}catch(error){failure=error;report.passed=false;report.failure=error.stack||String(error);}finally{await fs.writeFile(path.join(directory,'corkscrew-drive-report.json'),JSON.stringify(report,null,2));await browser.close();}
console.log(JSON.stringify({passed:report.passed,checks:report.checks.map(({name,passed})=>({name,passed})),collisionSamples:report.collisions.length,errors:report.errors,measurements:report.measurements},null,2));if(failure)throw failure;
