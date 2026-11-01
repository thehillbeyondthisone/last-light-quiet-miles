// Check enclosure in the actual exported cockpit, plus door/window clearances.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const phase=process.env.CABIN_PHASE||'after';
const audit=process.env.CABIN_AUDIT==='1';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
try{
  await page.goto('http://127.0.0.1:5196/?debug=1&scene=journey&post=0');
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  await page.locator('#hide-ui').click();
  const result=await page.evaluate(audit=>{
    const a=window.__nightDrive,T=window.THREE,car=a.cockpit.car;car.updateMatrixWorld(true);
    const opaque=[];car.traverse(o=>{if(o.isMesh&&o.visible&&!o.userData.action&&o.material.visible!==false&&!o.material.transparent&&!o.isInstancedMesh)opaque.push(o);});
    const cast=(origin,target)=>{const from=new T.Vector3(...origin),to=new T.Vector3(...target),d=from.distanceTo(to),ray=new T.Raycaster(from,to.sub(from).normalize(),.025,d+.07),hit=ray.intersectObjects(opaque,false)[0];return {closed:!!hit,distance:hit?.distance,targetDistance:d};};
    const sections={};
    for(const side of [-1,1]){
      const eye=[side<0?-.36:.50,1.15,.36];
      const sample=(name,points)=>sections[`${name}_${side}`]=points.map(p=>({target:p,...cast(eye,p)}));
      sample('hinge-jamb',[-.98,-.90,-.80,-.70,-.60,-.55].flatMap(z=>[.36,.52,.65,.73,.81,.85].map(y=>[side*.752,y,z])));
      sample('dash-door',[-.65,-.60,-.55].flatMap(z=>[.65,.72,.79,.84].map(y=>[side*.740,y,z])));
      sample('cowl',Array.from({length:15},(_,i)=>[-.70+i*.1,1.0,-1.034]));
    }
    const auditSections={},overlaps=[];
    if(audit){
      const surfaces=[];car.traverse(o=>{if(!o.isMesh||o.material.visible===false||o.material.colorWrite===false||o.userData.action||o.userData.wheelGrip)return;let visible=true;for(let p=o;p;p=p.parent)if(!p.visible)visible=false;if(visible)surfaces.push(o);});
      const probe=(name,from,to)=>{
        const p=new T.Vector3(...from),q=new T.Vector3(...to),d=p.distanceTo(q),hit=new T.Raycaster(p,q.sub(p).normalize(),.001,d).intersectObjects(surfaces,false)[0];
        (auditSections[name]??=[]).push({from,to,closed:!!hit});
      };
      for(const side of [-1,1]){
        for(const x of [.132,.136,.142,.655,.666,.676])for(const z of [-.53,-.4,0,.4,.77,.80])probe('roof-frame',[side*x,1.50,z],[side*x,1.71,z]);
        for(const z of [.88,.91,.93,.95,.97])for(const x of [-.6,-.4,-.2,0,.2,.4,.6])probe('rear-header',[x,1.36,z],[x,1.73,z]);
        for(const z of [.9,1.05,1.3,1.6,1.9])for(const y of [.48,.62,.76])probe('cargo-side',[side*.55,y,z],[side*.81,y,z]);
        for(const z of [.84,.89,.94,1.05,1.5,1.9])for(const x of [.0,.3,.61,.70])probe('rear-floor',[side*x,.60,z],[side*x,.055,z]);
        for(const z of [.80,.84,.89,.94])for(const y of [.14,.25,.34,.40])probe('rear-sill-riser',[side*.63,y,z],[side*.81,y,z]);
        for(const z of [1.0,1.15,1.3,1.45,1.6]){
          const glassTop=1.462-(z-.949)*(.565/.755);
          for(const dy of [.01,.03,.05])probe('quarter-window-upper-reveal',[side*.61,glassTop+dy,z],[side*.81,glassTop+dy,z]);
        }
        for(const z of [-.5,0,.5,.74])for(const dy of [.005,.018,.030]){
          const y=1.535+(z+.615)*(.05/1.4)+dy;
          probe('side-window-upper-reveal',[side*.60,y,z],[side*.81,y,z]);
        }
        for(const y of [1.1,1.3,1.5])for(const dz of [.01,.03]){
          const z=-.925+(y-.862)*(.31/.673)-dz;
          probe('A-pillar-reveal',[side*.60,y,z],[side*.81,y,z]);
        }
      }
      for(const x of [-.65,-.4,0,.4,.65])for(const y of [.455,.84,.855,.875])probe('hatch-lower-return',[x,y,1.90],[x,y,2.03]);
      const active=a.targets.filter(t=>t.visible&&t.layers.mask!==0x80000000);
      for(let i=0;i<active.length;i++)for(let j=i+1;j<active.length;j++){
        const l=active[i],r=active[j];if(l.userData.action===r.userData.action)continue;
        const L=new T.Box3().setFromObject(l),R=new T.Box3().setFromObject(r),v=L.clone().intersect(R).getSize(new T.Vector3());
        if(v.x>.0002&&v.y>.0002&&v.z>.0002)overlaps.push({left:l.userData.action,right:r.userData.action,overlap:v.toArray()});
      }
    }
    return {sections,auditSections,controlOverlaps:overlaps,misses:[...Object.entries(sections),...Object.entries(auditSections)].flatMap(([section,rows])=>rows.filter(r=>!r.closed).map(r=>({section,target:r.target||r.to}))),triangles:a.cockpit.diagnostics().authoredMeshTriangles,calls:a.renderer.info.render.drawCalls};
  },audit);
  // Neutral inspection lighting reveals silhouette openings without the night grade.
  await page.evaluate(()=>{const a=window.__nightDrive,T=window.THREE;const light=new T.PointLight(0xffffff,2.5,4);light.position.set(-.2,1.5,.35);a.rig.parent.add(light);a.state.rain=false;});
  for(const v of [
    {name:'driver-gap',position:[-.36,1.15,.36],target:[-.72,.84,-.59],fov:54},
    {name:'passenger-gap',position:[.50,1.15,.36],target:[.73,.80,-.59],fov:54},
    {name:'footwells',position:[-.10,1.15,.40],target:[0,.40,-.74],fov:83},
    {name:'driver-wide',position:[-.36,1.15,.36],target:[-.15,.97,-.65],fov:78},
    ...(audit?[
      {name:'roof-forward',position:[-.36,1.22,.36],target:[0,1.63,-.34],fov:95},
      {name:'roof-rear',position:[-.25,1.21,.27],target:[0,1.62,.86],fov:95},
      {name:'rear-center',position:[0,1.23,.28],target:[0,.91,1.72],fov:100},
      {name:'rear-left',position:[-.27,1.19,.14],target:[-.71,1.02,1.02],fov:80},
      {name:'rear-right',position:[.37,1.19,.14],target:[.71,1.02,1.02],fov:80},
      {name:'cargo-to-seats',position:[0,1.05,1.68],target:[0,.72,.52],fov:100},
      {name:'console',position:[-.12,1.39,.33],target:[.14,.57,-.10],fov:80}
    ]:[])
  ]){
    await page.evaluate(v=>{const a=window.__nightDrive;a.camera.position.set(...v.position);a.camera.lookAt(...v.target);a.camera.fov=v.fov;a.camera.updateProjectionMatrix();},v);
    await page.waitForTimeout(450);await page.screenshot({path:`evidence/cabin-seams-${phase}-${v.name}.png`});
  }
  result.movingParts=await page.evaluate(()=>{
    const a=window.__nightDrive,T=window.THREE,parts={};
    for(const side of [-1,1]){
      const id=side<0?'doorL':'doorR',door=a.cockpit.car.getObjectByName(side<0?'Driver door':'Passenger door');
      const origin=new T.Vector3(side<0?-.36:.50,.7,.2),target=new T.Vector3(side*.74,.7,.2),length=origin.distanceTo(target),direction=target.sub(origin).normalize();
      const mesh=[];door.traverse(o=>{if(o.isMesh&&!o.material.transparent&&o.material.visible!==false&&!o.userData.action)mesh.push(o);});
      const ray=new T.Raycaster(origin,direction,.025,length+.04);
      const closed=ray.intersectObjects(mesh,false).length>0;
      const rest=door.rotation.y;door.rotation.y=side<0?-1.05:1.05;door.updateMatrixWorld(true);
      const open=ray.intersectObjects(mesh,false).length===0;door.rotation.y=rest;door.updateMatrixWorld(true);
      parts[id]={closed,open};
    }
    // No fixed fill may cover the middle of either side window.
    const opaque=[];a.cockpit.car.traverse(o=>{if(o.isMesh&&!o.material.transparent&&o.material.visible!==false&&!o.userData.action)opaque.push(o);});
    parts.windows=[-1,1].map(side=>{const from=new T.Vector3(side<0?-.36:.50,1.15,.25),to=new T.Vector3(side*.742,1.20,.10),d=from.distanceTo(to);return new T.Raycaster(from,to.sub(from).normalize(),.025,d-.025).intersectObjects(opaque,false).length===0;});
    return parts;
  });
  // Exercise the runtime animations as well as their endpoint geometry.
  await page.evaluate(()=>{const a=window.__nightDrive;for(const id of ['doorL','doorR','window','windowDriver'])a.activate(id);});
  await page.waitForFunction(()=>{
    const a=window.__nightDrive,car=a.cockpit.car;
    return ['Driver door','Passenger door'].every(name=>{
      const door=car.getObjectByName(name),pane=door.children.find(o=>o.isMesh&&o.material.transparent&&o.material.opacity===.045);
      return Math.abs(door.rotation.y)>1.0&&pane?.position.y<-.68;
    });
  },null,{timeout:15000});
  result.animations='both doors open and both windows lower through the runtime controls';
  await page.evaluate(()=>{const a=window.__nightDrive;for(const id of ['doorL','doorR','window','windowDriver'])a.activate(id);});
  await page.waitForFunction(()=>{
    const car=window.__nightDrive.cockpit.car;
    return ['Driver door','Passenger door'].every(name=>{
      const door=car.getObjectByName(name),pane=door.children.find(o=>o.isMesh&&o.material.transparent&&o.material.opacity===.045);
      return Math.abs(door.rotation.y)<.01&&pane?.position.y>-.01;
    });
  },null,{timeout:15000});
  result.animations+='; both return closed';
  if(audit){
    result.controlRays=await page.evaluate(()=>{
      const a=window.__nightDrive,T=window.THREE,eye=a.rig.localToWorld(new T.Vector3(-.36,1.15,.36));a.cockpit.car.updateMatrixWorld(true);
      const targets=a.targets.filter(t=>t.layers.mask!==0x80000000&&t.visible);
      return ['tempUp','tempDown','recirc','defrost','beltL','beltR'].map(id=>{
        const target=targets.find(t=>t.userData.action===id),point=target.getWorldPosition(new T.Vector3());
        const hit=new T.Raycaster(eye,point.sub(eye).normalize()).intersectObjects(targets,false)[0];
        return {id,firstHit:hit?.object.userData.action};
      });
    });
    assert.ok(result.controlRays.every(r=>r.id===r.firstHit),JSON.stringify(result.controlRays));
    await page.evaluate(()=>{const a=window.__nightDrive;for(const id of ['ttopL','ttopR','visorL','visorR'])a.activate(id);});
    await page.waitForTimeout(1200);
    result.roofOpen=await page.evaluate(()=>{
      const a=window.__nightDrive,T=window.THREE,car=a.cockpit.car,opaque=[];
      car.traverse(o=>{if(o.isMesh&&o.visible&&o.material.visible!==false&&o.material.colorWrite!==false&&!o.userData.action&&!o.userData.wheelGrip){let visible=true;for(let p=o;p;p=p.parent)if(!p.visible)visible=false;if(visible)opaque.push(o);}});
      return [-1,1].map(side=>new T.Raycaster(new T.Vector3(side*.40,1.3,.20),new T.Vector3(0,1,0),.001,.45).intersectObjects(opaque,false).length===0);
    });
    assert.ok(result.roofOpen.every(Boolean),'T-top centers must remain open after removal');
    await page.evaluate(()=>{const a=window.__nightDrive;for(const id of ['ttopL','ttopR','visorL','visorR'])a.activate(id);});
    await page.waitForTimeout(1200);
    result.animations+='; visors deploy/retract and removed T-tops leave clear apertures';
  }
  result.errors=errors;
  await fs.writeFile(`evidence/cabin-seams-${phase}.json`,JSON.stringify(result,null,2));
  console.log(JSON.stringify({phase,misses:result.misses,controlOverlaps:result.controlOverlaps,triangles:result.triangles,movingParts:result.movingParts,animations:result.animations,errors},null,2));
  if(!phase.includes('before')){assert.deepEqual(result.misses,[]);assert.deepEqual(result.controlOverlaps,[]);assert.deepEqual(errors,[]);assert.ok(Object.values(result.movingParts).every(p=>Array.isArray(p)?p.every(Boolean):p.open&&p.closed));}
}finally{await browser.close();}
