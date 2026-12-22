import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage({viewport:{width:825,height:500}}),errors=[],checks=[];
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
      const a=window.deckMirror,d=a.deck.diagnostics(),face=a.deck.group.getObjectByName('Winamp full faceplate');
      const raycaster=new a.THREE.Raycaster(),point=new a.THREE.Vector3();
      const click=(action)=>{const target=a.targets.find(t=>t.userData.headUnit==='winamp'&&t.userData.action===action);target.getWorldPosition(point);raycaster.set(point.clone().add(new a.THREE.Vector3(0,0,.2)),new a.THREE.Vector3(0,0,-1));return raycaster.intersectObjects(a.targets,false)[0]?.object.userData.action;};
      const actions=['winampPlay','winampPause','winampStop','trackUp','trackDown','winampSeek0','winampSeek10','winampSeek20','winampVolume0','winampVolume10','winampBalance0','winampBalance5','winampBalance10','winampPlaylist','deckSource'].map(action=>[action,click(action)]);
      const previousSource=a.state.source;a.action(a.state,click('deckSource'));const sourceChanged=a.state.source!==previousSource;
      a.action(a.state,click('winampPlaylist'));a.draw();const playlist=a.deck.diagnostics().playlist&&!!click('winampTrack1');a.action(a.state,click('winampTrack1'));
      const selectedTrack=a.state.tapeIndex;
      a.action(a.state,click('winampSeek10'));const seek=a.state.tapeSeekPosition;
      a.action(a.state,click('winampPlay'));a.action(a.state,click('winampPlay'));const playing=a.state.tape;
      a.action(a.state,click('winampPause'));a.action(a.state,click('winampPause'));const paused=!a.state.tape;
      a.action(a.state,click('winampStop'));a.action(a.state,click('winampStop'));const stopped=!a.state.tape&&a.state.tapeIndex===selectedTrack;
      const replaced={alpine:a.alpine.group.visible,aspect:face.geometry.parameters.width/face.geometry.parameters.height,pixels:[face.material.map.image.width,face.material.map.image.height]};
      a.deck.setVisible(false);a.alpine.setVisible(true);a.draw();const restored={alpine:a.alpine.group.visible,winamp:a.deck.group.visible};
      const activeActions=a.targets.filter(t=>t.layers.mask===1).map(t=>t.userData.action);
      a.alpine.setVisible(false);a.deck.setVisible(true);a.draw();return{d,defaultSkin:a.defaultSkin,actions,replaced,restored,activeActions,sourceChanged,playlist,selectedTrack,seek,playing,paused,stopped};
    });
    assert.equal(deck.d.headUnit,'winamp');assert.deepEqual(deck.replaced.pixels,[275,116]);assert.ok(Math.abs(deck.replaced.aspect-275/116)<.001);
    assert.equal(deck.defaultSkin,'Classic');assert.equal(deck.replaced.alpine,false);
    for(const [action,hit] of deck.actions)assert.equal(hit,action,`${backend}: ${action} must raycast to its Winamp control`);
    assert.deepEqual(deck.restored,{alpine:true,winamp:false});assert.ok(deck.activeActions.includes('deckView'));assert.equal(deck.sourceChanged,true);
    assert.equal(deck.playlist,true);assert.equal(deck.selectedTrack,1);assert.equal(deck.seek,.5);assert.ok(deck.playing&&deck.paused&&deck.stopped);
    checks.push(`${backend} standalone Winamp with default/custom skin, transport, absolute sliders, playlist selection and independent Alpine controls`);
    if(backend==='webgl'){await page.evaluate(()=>{window.deckMirror.deck.setSkin(null);window.deckMirror.draw();});await page.screenshot({path:'evidence/headunit-after.png'});}
  }
  assert.deepEqual(errors,[]);await fs.writeFile('evidence/deck-mirror-tests.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({checks,errors},null,2));
}finally{await browser.close();}
