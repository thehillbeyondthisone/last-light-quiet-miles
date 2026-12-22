import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'playwright-core';

const base = process.env.NIGHT_DRIVE_URL || 'http://127.0.0.1:5196/';
const baseline = process.argv.includes('--baseline');
const label = baseline ? 'yokohama-bridge-before' : 'yokohama-bridge';
const candidates = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'];
let executablePath;
for (const path of candidates.filter(Boolean)) {
  try { await fs.access(path); executablePath = path; break; } catch {}
}
if (!executablePath) throw new Error('Set CHROME_PATH to the installed Chrome or Edge executable.');
await fs.mkdir('evidence', {recursive:true});
const browser = await chromium.launch({executablePath, headless:true, chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader', '--unsafely-disable-devtools-self-xss-warnings']});
const page = await browser.newPage({viewport:{width:1440, height:900}});
const errors = [];
const rendererWarnings = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', entry => {
  if (entry.type() === 'error') errors.push(entry.text());
  if (entry.type() === 'warning' && /shader|pipeline|framebuffer|webgpu|webgl/i.test(entry.text())) {
    rendererWarnings.push(entry.text());
  }
});
page.on('response', response => { if (response.status() >= 400) errors.push(response.url() + ' ' + response.status()); });

function frames(n = 8) {
  return page.evaluate(n => new Promise(resolve => {
    const step = () => --n ? requestAnimationFrame(step) : resolve();
    requestAnimationFrame(step);
  }), n);
}

// Position only the car, on its normal driving line. The production rig, eye,
// mesh occlusion, camera projection and geographic coordinates stay intact.
function parkAt(distance) {
  return page.evaluate(distance => {
    const {state, road, cruiseGuide} = window.__nightDrive;
    const samples = road.layout.samples;
    const p = samples.reduce((a,b) => Math.abs(a.distance-distance) < Math.abs(b.distance-distance) ? a : b);
    Object.assign(state, {x:p.x, z:p.z, heading:p.heading, roadHeight:p.y, roadPitch:p.pitch,
      roadSegment:p.segmentId, steer:0, speed:0, parked:true, gear:'P', cruise:false});
    cruiseGuide.reset();
    road.update(state, .25);
    return {distance:p.distance, x:p.x, z:p.z, heading:p.heading, height:p.y};
  }, distance);
}

// Count actual visible harbor pixels through the cockpit, including the effect
// of the dash, bridge deck, piers and railings. Direct eye renders with source
// materials replaced by two flat colors isolate the visible surface exactly.
function renderedView() {
  return page.evaluate(() => {
    const {road, camera, renderer, asyncCompile} = window.__nightDrive;
    const scene = road.frame.parent;
    const surface = [];
    scene.traverse(object => {
      if (object.isMesh && /Yokohama \/ (harbor sea|mapped water)$/.test(object.name)) surface.push(object);
    });
    if (!surface.length) throw new Error('No mapped harbor water meshes found.');
    const sourceMaterials = surface.map(object => object.material);
    const source = renderer.domElement;
    const canvas = document.createElement('canvas');
    canvas.width = source.width; canvas.height = source.height;
    const ctx = canvas.getContext('2d', {willReadFrequently:true});
    const draw = () => {
      renderer.render(scene, camera);
      ctx.drawImage(source,0,0);
      return ctx.getImageData(0,0,canvas.width,canvas.height).data;
    };
    const wheel = road.city.getObjectByName('Yokohama / Cosmo Clock silhouette');
    const FlatMaterial = wheel.getObjectByName('Cosmo Clock / illuminated rim').material.constructor;
    const red = new FlatMaterial({color:0xff0000, side:sourceMaterials[0].side, fog:false, toneMapped:false});
    const blue = new FlatMaterial({color:0x0000ff, side:sourceMaterials[0].side, fog:false, toneMapped:false});
    const mask = new Uint8Array(canvas.width * canvas.height);
    let visibleWater = 0, visibleRails = 0, reflectionPixels = 0, maxReflectionDelta = 0;
    let minX = canvas.width, minY = canvas.height, maxX = -1, maxY = -1;
    const compileEnabled = asyncCompile.diagnostics().enabled;
    asyncCompile.setEnabled(false);
    try {
      surface.forEach(o => {o.material = red;});
      const r = draw();
      surface.forEach(o => {o.material = blue;});
      const b = draw();
      for (let i=0; i<mask.length; i++) {
        const k = i * 4;
        if (r[k]-b[k] < 70 || b[k+2]-r[k+2] < 70) continue;
        mask[i] = 1; visibleWater++;
        const x = i % canvas.width, y = Math.floor(i / canvas.width);
        minX = Math.min(x,minX); maxX = Math.max(x,maxX); minY = Math.min(y,minY); maxY = Math.max(y,maxY);
      }
    } finally {
      surface.forEach((o,i) => {o.material = sourceMaterials[i];});
    }
    const ndc = wheel.getWorldPosition(camera.position.clone()).project(camera);
    const eye = road.frame.worldToLocal(camera.getWorldPosition(camera.position.clone()));
    const rails = [];
    scene.traverse(o => {if(o.isMesh && /International Bridge \/ (rail|white)$/.test(o.name)) rails.push(o);});
    const railMaterials = rails.map(o => o.material);
    try {
      if (rails.length) {
        rails.forEach(o => {o.material = red;});
        const r = draw();
        rails.forEach(o => {o.material = blue;});
        const b = draw();
        for (let k=0; k<r.length; k+=4) if (r[k]-b[k]>70 && b[k+2]-r[k+2]>70) visibleRails++;
      }
    } finally {
      rails.forEach((o,i) => {o.material = railMaterials[i];});
      red.dispose(); blue.dispose(); asyncCompile.setEnabled(compileEnabled);
    }
    const strength = sourceMaterials[0].userData.clockReflectionStrength;
    if (strength) {
      const current = strength.value;
      try {
        strength.value = 0;
        const off = draw();
        strength.value = 1;
        const on = draw();
        for(let i=0; i<mask.length; i++) {
          if (!mask[i]) continue;
          const k = i*4;
          const delta = Math.max(on[k]-off[k],on[k+1]-off[k+1],on[k+2]-off[k+2]);
          if (delta > 16) reflectionPixels++;
          maxReflectionDelta = Math.max(maxReflectionDelta,delta);
        }
      } finally {strength.value = current;}
    }
    draw();
    return {visibleWater, fraction:visibleWater / mask.length, bounds:[minX,minY,maxX,maxY],
      wheelNdc:ndc.toArray(), localEye:camera.position.toArray(), geographicEye:eye.toArray(),
      yaw:camera.rotation.y, pitch:camera.rotation.x, resolution:[canvas.width,canvas.height],
      rails:rails.map(o => o.name), visibleRails, reflectionPixels, maxReflectionDelta};
  });
}

async function look(rightDegrees, pitchDegrees) {
  const rotation = await page.evaluate(() => {
    const {x,y} = window.__nightDrive.camera.rotation;
    return {x,y};
  });
  const yaw = -rightDegrees*Math.PI/180;
  const pitch = pitchDegrees === undefined ? -.1 : pitchDegrees*Math.PI/180;
  const dx=(rotation.y-yaw)/.003, dy=(rotation.x-pitch)/.003;
  const x=dx>0?160:1250, y=dy>0?200:450;
  await page.mouse.move(x,y);
  await page.mouse.down({button:'right'});
  await page.mouse.move(x+dx,y+dy,{steps:8});
  await page.mouse.up({button:'right'});
  await page.mouse.move(840,850);
  await frames();
}

async function capture(name) {
  // Rendering inspection uses synchronous readbacks. Let the ordinary desktop
  // frame statistics recover and the intermittent wiper return below the glass.
  await page.waitForTimeout(2300);
  await page.waitForFunction(() => {
    const {state}=window.__nightDrive;
    return !state.wipers || Math.sin(state.wiperPhase) < -.75;
  });
  await page.screenshot({path:`evidence/${label}-${name}.png`});
}

const report = {baseline, errors, rendererWarnings};
try {
  const url = new URL(base);
  url.searchParams.set('scene','yokohama');
  await page.goto(url.href);
  await page.waitForFunction(() => window.__nightDrive?.ready, null, {timeout:120000});
  if (!baseline) {
    await page.getByRole('link',{name:/Start at International Bridge/}).click();
    await page.waitForFunction(() => window.__nightDrive?.ready, null, {timeout:120000});
    assert.equal(new URL(page.url()).searchParams.get('start'),'international-bridge');
    assert.equal(await page.locator('#intro h1').textContent(),'International Bridge');
  }
  report.seat = await page.evaluate(() => window.__nightDrive.camera.position.toArray());
  report.worldBundle = await page.evaluate(() => performance.getEntriesByType('resource')
    .map(entry => new URL(entry.name).pathname).find(path => /\/createYokohama-[^/]+\.js$/.test(path)));
  if (!baseline) {
    report.start = await page.evaluate(() => {
      const {road,state} = window.__nightDrive;
      const {stations} = road.layout.internationalBridge;
      const start = road.layout.samples.find(p => p.distance >= stations.approach);
      return {offset:Math.hypot(state.x-start.x,state.z-start.z),stations};
    });
    assert.ok(report.start.offset < .1, 'bridge entry opens at its signed approach in the left lane');
    await page.locator('#drive').click();
    const length = report.start.stations.exit - report.start.stations.approach + 5;
    await page.waitForFunction(length => {
      const {state} = window.__nightDrive;
      return state.travel >= length || state.contacts > 0;
    }, length, {timeout:120000});
    report.crossed = await page.evaluate(() => {
      const {state,road,cruiseGuide} = window.__nightDrive;
      return {travel:state.travel,contacts:state.contacts||0,speed:state.speed,
        guided:cruiseGuide.diagnostics().active,free:road.driveMap.footprintFree(state.x,state.z,state.heading)};
    });
    assert.ok(report.crossed.travel >= length && report.crossed.free && report.crossed.guided);
    assert.equal(report.crossed.contacts,0);
    assert.equal(await page.evaluate(() => window.__nightDrive.road.diagnostics().additionalRenderTargets),0);
    await page.keyboard.press('Space');
  }
  if (await page.locator('#console').isVisible()) await page.keyboard.press('Tab');
  await page.mouse.move(1180,36);
  await page.locator('#weather-toggle').click();
  const rainfall = page.locator('#weather-rain-amount');
  await rainfall.press('Home');
  await rainfall.press('PageUp');
  await rainfall.press('PageUp');
  assert.equal(await rainfall.inputValue(), '20');
  await page.locator('#weather-close').click();
  if (await page.evaluate(() => !window.__nightDrive.state.wipers)) await page.keyboard.press('v');
  await page.mouse.move(840,850);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#toast')).opacity === '0');
  report.approachPose = await parkAt(1260);
  await frames(12);
  await capture('approach');
  report.forward = await renderedView();
  report.crossingPose = await parkAt(1330);
  await frames(12);
  await look(58);
  await capture('harbor');
  report.harbor = await renderedView();
  if (!baseline) {
    report.wheelPose = await parkAt(1315);
    await look(50,0);
    await capture('wheel');
    report.wheel = await renderedView();
    await parkAt(1300);
    await look(-58,-3);
    await capture('bay');
    report.openBay = await renderedView();
    assert.ok(report.forward.visibleWater > 3000 && report.forward.visibleRails > 3000);
    assert.ok(report.forward.reflectionPixels > 120 && report.forward.maxReflectionDelta > 35,
      'water carries visible wheel light through the forward-facing glass');
    assert.ok(report.wheel.visibleWater > 22000 && report.wheel.visibleRails > 9000);
    assert.ok(report.wheel.reflectionPixels > 950 && report.wheel.maxReflectionDelta > 65,
      'the right quarter shows distributed wheel light across the exposed water');
    assert.ok(report.openBay.visibleWater > 30000 && report.openBay.visibleRails > 5000);
    assert.ok(report.openBay.reflectionPixels < report.wheel.reflectionPixels / 4,
      'wheel light stays geographically tied to the wheel side of the crossing');
    assert.deepEqual(report.wheel.localEye, report.seat);
    assert.deepEqual(report.openBay.localEye, report.seat);
  }
  assert.deepEqual(report.forward.localEye, report.seat);
  assert.deepEqual(report.harbor.localEye, report.seat);
  assert.ok(Math.abs(report.forward.yaw) < .001);
  assert.ok(Math.abs(report.harbor.yaw + 58*Math.PI/180) < .01);
  assert.deepEqual(errors, []);
  assert.ok(!rendererWarnings.some(w => /validation error|compile failed|link failed|invalid framebuffer|incomplete framebuffer/i.test(w)),
    'the desktop renderer completes the water and bridge draw passes');
  console.log(JSON.stringify(report, null, 2));
} finally {
  await fs.writeFile(`evidence/${label}-view.json`, JSON.stringify(report,null,2));
  await browser.close();
}
