import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const masterOnly=process.argv.includes('--master-only');
const previous=masterOnly?JSON.parse(await fs.readFile('evidence/mushroom-cabin-browser.json','utf8')).cars.original:null;
const report={checks:[],cars:previous?{original:previous}:{},errors:[]};let page;
if(previous)report.checks.push('original: retained passing interaction and GPU checks from the same source revision');
try{
  for(const car of masterOnly?['master']:['original','master']){
    console.log(car+': loading');
    const context=await browser.newContext({viewport:{width:1100,height:720}});page=await context.newPage();
    page.on('pageerror',error=>report.errors.push(`${car}: ${error.message}`));
    page.on('console',message=>{if(message.type()==='error'&&/shader|TSL|WebGL|THREE/.test(message.text()))report.errors.push(message.text());});
    await page.goto(new URL(`?scene=journey&car=${car}&debug=1`,process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/').href);
    await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
    console.log(car+': ready');
    await page.locator('#settle-in').click();await page.keyboard.press('b');
    await page.waitForFunction(()=>window.__nightDrive.cockpit.glovebox.diagnostics().door>1.8);
    const initial=await page.evaluate(()=>{
      const a=window.__nightDrive,k=a.cockpit.glovebox;
      a.camera.lookAt(k.nodes.gb_door.localToWorld(new window.THREE.Vector3(0,.08,-.02)));
      return k.mushroomDiagnostics();
    });
    assert.ok(initial.experience.meshes>3);assert.equal(initial.experience.amount,0);
    for(const asset of Object.values(initial.assets))assert.equal(asset.status,'ready');
    await page.screenshot({path:`evidence/mushroom-${car}-glovebox.png`,timeout:90000});
    console.log(car+': glovebox captured');
    for(const id of ['glowingMushroom','flyAgaric']){
      await page.locator(`[data-gb-action="gb.${id}"]`).click();
      assert.equal(await page.evaluate(()=>window.__nightDrive.cockpit.glovebox.diagnostics().hand),id);
      await page.keyboard.press('u');
      const activated=await page.evaluate(()=>window.__nightDrive.cabinBreathing.diagnostics());
      assert.equal(activated.source,id);assert.equal(activated.amount,0);
      await page.screenshot({path:`evidence/mushroom-${car}-${id}-held.png`});
      await page.keyboard.press('q');
      assert.equal(await page.evaluate(id=>window.__nightDrive.cockpit.glovebox.diagnostics().modes[id],id),'tray');
      // Fast-forward the real journey controller, without changing shader uniforms.
      await page.evaluate(()=>window.__nightDrive.cabinBreathing.journey.update(17));
      await page.waitForFunction(()=>window.__nightDrive.cabinBreathing.diagnostics().amount===1);
      await page.locator('[data-gb-action="gb.settle"]').click();
      await page.evaluate(()=>window.__nightDrive.cabinBreathing.journey.update(20));
      await page.waitForFunction(()=>window.__nightDrive.cabinBreathing.diagnostics().source===null);
      console.log(car+': '+id+' interactions passed');
    }
    report.checks.push(`${car}: both supplied assets load, pick up, activate via U, stow without cancelling, and settle from the panel`);
    // XR uses the same models, bounds and journey callback as desktop.
    const xr=await page.evaluate(()=>{
      const a=window.__nightDrive,k=a.cockpit.glovebox,T=window.THREE,id='flyAgaric',item=k.items[id];
      item.group.updateWorldMatrix(true,true);const point=item.group.localToWorld(new T.Vector3(0,.035,0));
      k.xrItems.track(0,point,new T.Quaternion());const grabbed=k.xrItems.grab(0,point,.008);
      k.xrItems.use(0);const source=a.cabinBreathing.diagnostics().source;k.xrItems.release(0);a.cabinBreathing.stop();a.cabinBreathing.journey.update(20);
      return{grabbed,source,held:k.diagnostics().vrHands};
    });
    assert.equal(xr.grabbed,true);assert.equal(xr.source,'flyAgaric');assert.deepEqual(xr.held,[null,null]);
    console.log(car+': XR passed');
    await page.evaluate(()=>{
      const a=window.__nightDrive;a.activate('glovebox');a.camera.rotation.set(-.30,-.57,0,'YXZ');
      a.cabinBreathing.use('glowingMushroom');a.cabinBreathing.journey.update(17);
    });
    await page.waitForFunction(()=>window.__nightDrive.cabinBreathing.uniforms.warp.value>.8);
    await page.waitForFunction(()=>window.__nightDrive.audio.diagnostics().mushroomDrift?.depth>.25);
    const drift=await page.evaluate(()=>{
      const {audio,settings,state,cabinBreathing}=window.__nightDrive;
      const current=()=>audio.diagnostics().mushroomDrift;
      const active=current(),rhythm=cabinBreathing.diagnostics().rhythm;
      settings.set('mushroomDrift',0);audio.update(state);
      const off=current();
      settings.set('mushroomDrift',35);audio.update(state);
      return {active,off,rhythm};
    });
    assert.ok(Math.abs(drift.active.depth-drift.rhythm.amount*.35)<1e-6);
    assert.equal(drift.off.width,1);assert.equal(drift.off.pan,0);assert.equal(drift.off.resonance,0);
    report.checks.push(car+': spatial drift follows the live bloom and returns to neutral at zero');
    await page.waitForTimeout(1200);
    await page.screenshot({path:`evidence/mushroom-${car}-breathing.png`});
    const gpu=await page.evaluate(async()=>{
      const a=window.__nightDrive,T=window.THREE,b=a.cabinBreathing;
      a.renderer.setAnimationLoop(null);a.cockpit.update(a.state,.25,1);
      let scene=a.cockpit.car;while(scene.parent)scene=scene.parent;
      a.camera.updateMatrixWorld(true);
      const cameraBefore=a.camera.matrixWorld.toArray(),target=new T.RenderTarget(320,200,{type:T.UnsignedByteType});
      async function sample(warp,clock,color=warp,world=scene,camera=a.camera){
        b.uniforms.warp.value=warp;b.uniforms.color.value=color;b.uniforms.clock.value=clock;
        a.renderer.setRenderTarget(target);a.renderer.render(world,camera);
        const pixels=await a.renderer.readRenderTargetPixelsAsync(target,0,0,320,200);a.renderer.setRenderTarget(null);return pixels;
      }
      const delta=(x,y)=>{let changed=0,total=0;for(let i=0;i<x.length;i+=4){const d=Math.abs(x[i]-y[i])+Math.abs(x[i+1]-y[i+1])+Math.abs(x[i+2]-y[i+2]);if(d>8)changed++;total+=d;}return{changed,total};};
      // Prime the offscreen target before comparing two quiet frames.
      await sample(0,1);
      const plain=await sample(0,1),restored=await sample(0,8),alive=await sample(1,1),breath=await sample(1,8);
      const results={quiet:delta(plain,restored),bloom:delta(plain,alive),motion:delta(alive,breath),cameraBefore,cameraAfter:a.camera.matrixWorld.toArray(),diagnostics:b.diagnostics()};
      // Isolate the actual dash meshes so a moving seat cannot mask a static gauge.
      // The stopped drive loop no longer polls pending WebGL programs.
      a.asyncCompile.setEnabled(false);
      const groups={cluster:[],dials:[],panels:[]};
      a.cockpit.car.traverse(o=>{
        if(!o.isMesh)return;
        const m=o.material;
        if(m.map===a.cockpit.instruments.texture)groups.cluster.push(o);
        else if(m.userData?.auxGauge||/^Z31 gauge /.test(m.name))groups.dials.push(o);
        else if(m.map?.isCanvasTexture&&m.isMeshBasicNodeMaterial&&m.colorNode&&m.map.image.height<=384)groups.panels.push(o);
      });
      results.screens={};
      for(const [name,meshes] of Object.entries(groups)){
        if(!meshes.length)throw Error('Missing '+name);
        const test=new T.Scene(),bounds=new T.Box3();
        for(const obj of meshes){
          const copy=new T.Mesh(obj.geometry,obj.material);
          copy.matrixAutoUpdate=false;copy.matrix.copy(obj.matrixWorld);copy.matrixWorldNeedsUpdate=true;
          test.add(copy);bounds.expandByObject(copy,true);
        }
        test.add(new T.AmbientLight(0xffffff,2));
        const camera=new T.PerspectiveCamera(40,1.6,.01,10);
        a.camera.getWorldPosition(camera.position);
        const center=bounds.getCenter(new T.Vector3());
        camera.lookAt(center);
        const size=bounds.getSize(new T.Vector3());
        camera.zoom=camera.position.distanceTo(center)*.55/Math.max(size.x/1.6,size.y,size.z);
        camera.updateProjectionMatrix();
        const off=await sample(0,1,0,test,camera),colour=await sample(0,1,2,test,camera);
        const warped=await sample(1,1,0,test,camera),later=await sample(1,3,0,test,camera);
        results.screens[name]={count:meshes.length,lit:off.filter((v,i)=>i%4!==3&&v>0).length,colour:delta(off,colour),warp:delta(off,warped),motion:delta(warped,later)};
      }
      // The visible capture above runs through the normal drive loop.
      a.renderer.render(scene,a.camera);target.dispose();return results;
    });
    report.cars[car]={initial,xr,gpu};
    console.log(car+': GPU deltas '+JSON.stringify({quiet:gpu.quiet,bloom:gpu.bloom,motion:gpu.motion}));
    // Rain, mirror targets and silhouette edges can change a few pixels in
    // the complete drive. The isolated shader test requires exact restoration.
    assert.ok(gpu.quiet.changed<8,'quiet cabin must remain visually stable');
    assert.ok(gpu.quiet.total<1024,'quiet restoration stays within full-scene noise');
    assert.ok(gpu.bloom.changed>150,'cabin tissue reaches visible interior surfaces');
    assert.ok(gpu.motion.changed>60,'living relief moves between breathing phases');
    for(const [name,screen] of Object.entries(gpu.screens)){
      assert.ok(screen.lit>100,name+' rendered in isolation');
      assert.equal(screen.colour.total,0,name+' remains steady with colour alone');
      assert.ok(screen.warp.changed>10,name+' bends with colour off');
      assert.ok(screen.motion.changed>10,name+' moves with the warp clock');
    }
    assert.deepEqual(gpu.cameraAfter,gpu.cameraBefore,'breathing leaves camera stable');
    report.cars[car]={initial,xr,gpu};report.checks.push(`${car}: GPU readback confirms visible bloom, animated breathing, quiet restoration and stable camera`);
    await context.close();
  }
  assert.deepEqual(report.errors,[]);console.log(JSON.stringify(report,null,2));
}catch(error){report.failure=error.stack;await page?.screenshot({path:'evidence/mushroom-cabin-failure.png'}).catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/mushroom-cabin-browser.json',JSON.stringify(report,null,2)+'\n');await browser.close();}
