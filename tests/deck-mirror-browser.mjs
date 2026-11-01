import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage({viewport:{width:825,height:348}}),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));
try{
  for(const backend of ['webgl','webgpu']){
    await page.goto(new URL(`tests/deck-mirror-scene.html?${backend}`,origin).href);
    await page.waitForFunction(()=>window.deckMirror);
    const mirror=await page.evaluate(()=>window.deckMirror.mirror());
    assert.ok(mirror.top[0]>200&&mirror.top[2]<10,`${backend}: sky-side red must remain above the blue road-side marker`);
    assert.ok(mirror.bottom[2]>200&&mirror.bottom[0]<10,`${backend}: road-side blue must remain below the red sky-side marker`);
    checks.push(`${backend} mirror keeps vertical scene orientation`);
    const deck=await page.evaluate(()=>{
      const a=window.deckMirror,d=a.deck.diagnostics(),face=a.deck.group.getObjectByName('Winamp full faceplate'),nose=a.deck.group.getObjectByName('Alpine detachable nose'),chassis=a.deck.group.getObjectByName('Alpine chassis');
      const raycaster=new a.THREE.Raycaster(),point=new a.THREE.Vector3();
      const click=(action)=>{const target=a.targets.find(t=>t.userData.headUnit==='winamp'&&t.userData.action===action);target.getWorldPosition(point);raycaster.set(point.clone().add(new a.THREE.Vector3(0,0,.2)),new a.THREE.Vector3(0,0,-1));return raycaster.intersectObjects(a.targets,false)[0]?.object.userData.action;};
      const actions=['tape','tapeStop','trackUp','trackDown','tapeFF','tapeRew','volUp','volDown','balL','balR','deckView','deckSource'].map(action=>[action,click(action)]);
      const previousSource=a.state.source;a.action(a.state,click('deckSource'));const sourceChanged=a.state.source!==previousSource;
      const replaced={nose:nose.visible,chassis:chassis.visible,aspect:face.geometry.parameters.width/face.geometry.parameters.height,pixels:[face.material.map.image.width,face.material.map.image.height]};
      a.state.deckView=0;a.draw();const restored={nose:nose.visible,chassis:chassis.visible,skin:a.deck.group.getObjectByName('Winamp complete head unit').visible};
      const activeActions=a.targets.filter(t=>t.layers.mask===1).map(t=>t.userData.action);
      a.state.deckView=1;a.draw();return{d,actions,replaced,restored,activeActions,sourceChanged};
    });
    assert.equal(deck.d.headUnit,'winamp');assert.deepEqual(deck.replaced.pixels,[275,116]);assert.ok(Math.abs(deck.replaced.aspect-275/116)<.001);
    assert.equal(deck.replaced.nose,false);assert.equal(deck.replaced.chassis,false);
    for(const [action,hit] of deck.actions)assert.equal(hit,action,`${backend}: ${action} must raycast to its Winamp control`);
    assert.deepEqual(deck.restored,{nose:true,chassis:true,skin:false});assert.ok(deck.activeActions.includes('deckView'));assert.equal(deck.sourceChanged,true);
    checks.push(`${backend} complete Winamp unit replaces Alpine geometry, preserves skin aspect, handles transport/volume/source and restores Alpine`);
    if(backend==='webgl')await page.screenshot({path:'evidence/headunit-after.png'});
  }
  assert.deepEqual(errors,[]);await fs.writeFile('evidence/deck-mirror-tests.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({checks,errors},null,2));
}finally{await browser.close();}
