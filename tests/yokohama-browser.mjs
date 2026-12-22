import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {contains} from '../tools/yokohama/geometry.mjs';
import {createYokohamaLayout} from '../src/z31/yokohama/route.js';

const origin = new URL(process.env.NIGHT_DRIVE_URL || 'http://127.0.0.1:5196/');
const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
let executablePath;
for (const candidate of candidates) {
  try { await fs.access(candidate); executablePath = candidate; break; } catch {}
}
if (!executablePath) throw new Error('Set CHROME_PATH to an installed Chrome or Edge browser.');

await fs.mkdir('evidence', {recursive:true});
const browser = await chromium.launch({
  executablePath, headless:true, chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader', '--unsafely-disable-devtools-self-xss-warnings'],
});
const page = await browser.newPage({viewport:{width:1440, height:900}});
const result = {checkedAt:new Date().toISOString(), errors:[], failedRequests:[], mediaPreloads:[]};
page.on('pageerror', error => result.errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') result.errors.push(message.text()); });
page.on('response', response => {
  if (response.status() >= 400) result.failedRequests.push({url:response.url(), status:response.status()});
});
page.on('requestfailed', request => {
  const failure = {url:request.url(), error:request.failure()?.errorText};
  // Chrome may stop buffering an idle audio element after it has read metadata.
  if (new URL(request.url()).pathname === '/local-tape.mp3' && failure.error === 'net::ERR_ABORTED') result.mediaPreloads.push(failure);
  else result.failedRequests.push(failure);
});

const waitFrames = (count = 12) => page.evaluate(count => new Promise(resolve => {
  const frame = () => --count ? requestAnimationFrame(frame) : resolve();
  requestAnimationFrame(frame);
}), count);

async function snapshot() {
  return page.evaluate(() => {
    const app = window.__nightDrive;
    const {world, loopMeters, post, atmosphere, state, cruiseGuide, calls, triangles, frameMs, glRenderer} = app.diagnostics();
    return {
      world, loopMeters, post, atmosphere, cruiseGuide, calls, triangles, frameMs, glRenderer,
      drive:{x:state.x, z:state.z, heading:state.heading, travel:state.travel, speed:state.speed,
        cruise:state.cruise, contacts:state.contacts || 0, zone:state.roadZone},
      free:app.road.driveMap.footprintFree(state.x, state.z, state.heading),
      seat:app.camera.position.toArray(),
    };
  });
}

try {
  await page.goto(new URL('/launcher.html', origin).href);
  await page.getByRole('button', {name:/Yokohama/i}).click();
  const enter = page.locator('#launch-drive');
  assert.equal(new URL(await enter.getAttribute('href'), origin).searchParams.get('scene'), 'yokohama');
  await enter.click();
  await page.waitForFunction(() => window.__nightDrive?.ready, null, {timeout:120000});
  assert.equal(new URL(page.url()).searchParams.get('scene'), 'yokohama');
  assert.match(await page.title(), /Yokohama/i);
  assert.equal(await page.locator('#scene').inputValue(), 'yokohama');
  await waitFrames();
  result.start = await snapshot();
  assert.ok(result.start.loopMeters >= 3000 && result.start.loopMeters <= 5000);
  const world = result.start.world;
  assert.equal(world.yokohama && world.closed, true);
  assert.ok(world.roads > 0 && world.mappedBuildings > 0 && world.coastlineWays > 0);
  assert.ok(world.visibleChunks > 0 && world.visibleChunks <= world.buildingBatches);
  assert.ok(world.localLightPool > 0 && world.localLightPool <= 3);
  assert.equal(world.additionalRenderTargets, 0);
  assert.ok(result.start.calls > 0 && result.start.triangles > 0);
  assert.equal(result.start.free, true);
  assert.match(await page.locator('#intro .eyebrow').innerText(), /Yokohama/i);
  assert.equal(await page.locator('#map-credit').isVisible(), true);
  assert.match(await page.locator('#map-credit').innerText(), /OpenStreetMap/i);
  assert.equal(result.start.cruiseGuide.geographic, true);
  console.log('The launcher opens the mapped route and its drivable start.');

  await page.locator('#drive').click();
  await page.waitForFunction(() => {
    const s = window.__nightDrive.state;
    return s.travel >= 150 || s.contacts > 0;
  }, null, {timeout:90000});
  result.drive = await snapshot();
  assert.ok(result.drive.drive.travel >= 150);
  assert.equal(result.drive.drive.cruise, true);
  assert.equal(result.drive.drive.contacts, 0);
  assert.equal(result.drive.free, true);
  assert.deepEqual(result.drive.seat, result.start.seat);

  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(() => !window.__nightDrive.cruiseGuide.diagnostics().active);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.press('Space');
  assert.equal((await snapshot()).drive.speed, 0);
  assert.equal(await page.locator('#console').isVisible(),false);
  await page.keyboard.press('Tab');
  await page.locator('#console').waitFor({state:'visible'});
  console.log('The production drive passes the overhead crossing over 150 m, accepts steering and parks.');

  await page.locator('#quality').selectOption('low');
  await waitFrames();
  const low = await snapshot();
  assert.equal(low.atmosphere.reflectionActive, false);
  assert.equal(low.world.low, true);
  await page.locator('#quality').selectOption('balanced');
  await waitFrames();
  const balanced = await snapshot();
  assert.equal(balanced.atmosphere.reflectionActive, true);
  assert.ok(low.world.visibleChunks <= balanced.world.visibleChunks, 'Low reduces the scenery draw distance');
  assert.ok(balanced.atmosphere.reflectionResolutionScale <= 0.5);
  assert.ok(balanced.atmosphere.heightFrameSkip > 1);
  result.rain = await page.evaluate(async () => {
    const {positions, floorY} = await window.__nightDrive.atmosphere.readRainSnapshot();
    return {drops:positions.length / 3, finite:positions.every(Number.isFinite) && floorY.every(Number.isFinite)};
  });
  assert.ok(result.rain.drops > 0 && result.rain.finite);
  result.reflection = await page.evaluate(async () => {
    const [ground] = await window.__nightDrive.atmosphere.readReflectionSnapshot();
    return {width:ground.width, height:ground.height, finite:ground.pixels.every(Number.isFinite),
      lit:ground.pixels.reduce((sum, value, index) => sum + Number(index % 4 !== 3 && value > .005), 0)};
  });
  assert.ok(result.reflection.finite && result.reflection.lit > 100);
  console.log('Rain and wet-road reflection readbacks are finite, and Low effects disables planar reflections.');

  await page.locator('#hide-ui').click();
  await page.mouse.move(740, 330);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('header')).opacity === '0');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#toast')).opacity === '0');
  await page.screenshot({path:'evidence/yokohama-drive.png'});
  await page.mouse.move(1150, 38);
  await page.locator('#weather-toggle').click();
  const rainfall = page.locator('#weather-rain-amount');
  await rainfall.press('Home');
  for (let i = 0; i < 3; i++) await rainfall.press('PageUp');
  assert.equal(await rainfall.inputValue(), '30');
  await page.locator('#weather-close').click();
  await page.keyboard.press('v');
  // Capture the wheel approach from the same seat, using a point on the actual
  // left-hand drive line. Reposition only after the uninterrupted driving test.
  result.wheelApproach = await page.evaluate(() => {
    const {road, state} = window.__nightDrive;
    const wheel = road.city.getObjectByName('Yokohama / Cosmo Clock silhouette');
    if (!wheel) throw new Error('Cosmo Clock is absent from the waterfront scene.');
    let best = null, bestScore = Infinity;
    for (const p of road.layout.samples) {
      const dx = wheel.position.x - p.x, dz = wheel.position.z - p.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 90 || distance > 450) continue;
      const alignment = (-Math.sin(p.heading) * dx - Math.cos(p.heading) * dz) / distance;
      if (alignment < .86) continue;
      const score = (1 - alignment) * 450 + Math.abs(distance - 310) * .45;
      if (score < bestScore) { best = p; bestScore = score; }
    }
    if (!best) throw new Error('No forward-facing mapped approach to Cosmo Clock.');
    const {x, z, heading, distance, zone} = best;
    Object.assign(state, {x, z, heading, roadHeight:best.y, roadPitch:best.pitch, roadSegment:best.segmentId, steer:0});
    return {x, z, heading, distance, zone};
  });
  await waitFrames(18);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#toast')).opacity === '0');
  assert.equal((await snapshot()).free, true);
  await page.screenshot({path:'evidence/yokohama-cosmo-clock.png'});
  result.bridge = await page.evaluate(() => {
    const {road, state} = window.__nightDrive;
    const candidates = road.layout.samples.filter(p => /international bridge/i.test(p.zone));
    if (!candidates.length) throw new Error('International Bridge is missing from the drive line.');
    const p = candidates[Math.floor(candidates.length / 2)];
    Object.assign(state, {x:p.x, z:p.z, heading:p.heading, roadHeight:p.y, roadPitch:p.pitch, roadSegment:p.segmentId, steer:0});
    return {x:p.x, z:p.z, heading:p.heading, distance:p.distance, zone:p.zone};
  });
  await waitFrames(18);
  assert.equal((await snapshot()).free, true);
  await page.screenshot({path:'evidence/yokohama-bridge.png'});
  // Regression for OSM's raised roof crossing Minatomirai-Odori. A zero-based
  // building extrusion here previously put a solid wall in front of cruise.
  const data = JSON.parse(await fs.readFile(new URL('../src/z31/yokohama/map.json', import.meta.url), 'utf8'));
  const roof = data.buildings.find(b => b.id === 165141507);
  const underneath = createYokohamaLayout(data).samples.find(p => contains(roof.points, [p.x, p.z]));
  assert.ok(underneath);
  result.roofClearance = await page.evaluate(({x, z, y}) => {
    const hits = [];
    for (const batch of window.__nightDrive.road.city.children) {
      if (!batch.name.startsWith('Yokohama / geographic batch / ')) continue;
      const pos = batch.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 3) {
        const ax = pos.getX(i), az = pos.getZ(i);
        const bx = pos.getX(i+1) - ax, bz = pos.getZ(i+1) - az;
        const cx = pos.getX(i+2) - ax, cz = pos.getZ(i+2) - az;
        const det = bx * cz - bz * cx;
        if (Math.abs(det) < 1e-6) continue;
        const u = ((x - ax) * cz - (z - az) * cx) / det;
        const v = (bx * (z - az) - bz * (x - ax)) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        hits.push(pos.getY(i) * (1-u-v) + pos.getY(i+1) * u + pos.getY(i+2) * v - y);
      }
    }
    return hits.length ? Math.min(...hits) : null;
  }, underneath);
  assert.ok(result.roofClearance > 2, `rendered underside leaves actual vehicle clearance: ${result.roofClearance} m`);
  if (result.mediaPreloads.length) {
    const tape = await page.request.get(new URL('/local-tape.mp3', origin).href, {headers:{Range:'bytes=0-2047'}});
    assert.ok(tape.ok() && (await tape.body()).length > 0, 'the canceled audio preload resolves on a real range request');
    await tape.dispose();
  }
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.failedRequests, []);
} catch (error) {
  result.error = error.stack;
  await page.screenshot({path:'evidence/yokohama-failure.png', timeout:5000}).catch(() => {});
  throw error;
} finally {
  await fs.writeFile('evidence/yokohama-browser.json', JSON.stringify(result, null, 2));
  await browser.close();
}
