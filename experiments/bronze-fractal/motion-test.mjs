import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const directory = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
const page = await browser.newPage({viewport: {width: 1440, height: 900}});
const report = {
  url: 'http://127.0.0.1:5198/experiments/bronze-fractal/',
  scope: 'Headless desktop WebGPU functional checks and 3-second renderer frame-interval samples. These are not GPU timings, headroom measurements, or foreground/Quest certification.',
  errors: [], checks: [], stages: [], measurements: [],
};
page.on('pageerror', error => report.errors.push({type: 'pageerror', message: error.message}));
page.on('console', message => {
  if (message.type() === 'error') report.errors.push({type: 'console', message: message.text()});
});

function check(name, value, details) {
  report.checks.push({name, passed: Boolean(value), details});
  assert.ok(value, `${name}: ${JSON.stringify(details)}`);
}

async function latticeTransforms() {
  return page.evaluate(() => {
    const app = window.__bronzeTest;
    app.scene.updateMatrixWorld(true);
    const root = app.fractalRoot || app.scene.getObjectByName('Bronze / impossible recursive highway');
    return root.children.map(group => group.matrixWorld.toArray());
  });
}

function transformDifference(before, after) {
  let maximum = 0, groupsChanged = 0;
  before.forEach((matrix, index) => {
    const delta = Math.max(...matrix.map((value, component) => Math.abs(value - after[index][component])));
    maximum = Math.max(maximum, delta);
    if (delta > .00001) groupsChanged++;
  });
  return {maximum, groupsChanged};
}

async function stage(name, time, z) {
  await page.evaluate(({time, z}) => {
    const app = window.__bronzeTest;
    app.setMode(3); app.setMotion(false); app.setPose(0, z); app.setTime(time);
  }, {time, z});
  await page.waitForTimeout(500);
  await page.screenshot({path: path.join(directory, `${name}.png`)});
  const diagnostic = await page.evaluate(() => window.__bronzeTest.diagnostics());
  report.stages.push({name, screenshot: `${name}.png`, ...diagnostic});
  check(`${name} has finite pose and correct deterministic time`,
    diagnostic.position.every(Number.isFinite) && diagnostic.worldTime === time && diagnostic.position[2] === z,
    {time: diagnostic.worldTime, position: diagnostic.position});
}

let failure;
try {
  await page.goto(report.url);
  await page.waitForFunction(() => window.__bronzeTest?.ready, null, {timeout: 120000});
  await page.evaluate(() => {
    const app = window.__bronzeTest;
    app.setPose(0, 18); app.setMotion(false); app.setTime(0);
  });
  await page.waitForTimeout(1800);
  const baseline = await page.evaluate(() => window.__bronzeTest.diagnostics());
  check('Renderer uses WebGPU', /WebGPU/.test(baseline.backend), baseline.backend);

  // The vehicle stays parked. Actual world matrices, rather than a changing
  // diagnostic counter, must prove that the architecture moves independently.
  await page.evaluate(() => {window.__bronzeTest.setPose(0, 18); window.__bronzeTest.setTime(12);});
  const beforeMotion = await latticeTransforms();
  const poseBefore = await page.evaluate(() => window.__bronzeTest.diagnostics().position);
  await page.evaluate(() => window.__bronzeTest.setTime(14));
  const afterMotion = await latticeTransforms();
  const poseAfter = await page.evaluate(() => window.__bronzeTest.diagnostics().position);
  const motionDelta = transformDifference(beforeMotion, afterMotion);
  check('Parked architecture changes its real transforms', motionDelta.groupsChanged >= 10 && motionDelta.maximum > .05, motionDelta);
  check('Vehicle remains parked during impossible motion', JSON.stringify(poseBefore) === JSON.stringify(poseAfter), {poseBefore, poseAfter});

  await page.evaluate(() => window.__bronzeTest.setMotion(true));
  await page.locator('#motion').click();
  const frozenStart = await page.evaluate(() => window.__bronzeTest.diagnostics());
  const frozenMatrices = await latticeTransforms();
  await page.waitForTimeout(400);
  const frozenEnd = await page.evaluate(() => window.__bronzeTest.diagnostics());
  const frozenDelta = transformDifference(frozenMatrices, await latticeTransforms());
  check('Freeze button stops the world clock and geometry', !frozenEnd.motion && frozenEnd.worldTime === frozenStart.worldTime && frozenDelta.maximum < .000001,
    {start: frozenStart.worldTime, end: frozenEnd.worldTime, ...frozenDelta});
  await page.locator('#motion').click();
  await page.waitForTimeout(200);
  const resumed = await page.evaluate(() => window.__bronzeTest.diagnostics());
  check('Resume button restarts the world clock', resumed.motion && resumed.worldTime > frozenEnd.worldTime, {before: frozenEnd.worldTime, after: resumed.worldTime});

  await stage('awakening', 0, 18);
  await stage('unfolding', 8, -12);
  await stage('inside-recursion', 24, -70);
  const enclosed = report.stages.at(-1);
  check('The car enters the enclosing highway', enclosed.engulfment === 1 && enclosed.highway.foldedSheets === 2 && enclosed.highway.roadInstances > 100 && enclosed.lattice.rootZ === -70,
    {engulfment: enclosed.engulfment, highway: enclosed.highway, lattice: enclosed.lattice});

  const bounds = await page.evaluate(() => {
    const app = window.__bronzeTest;
    app.scene.updateMatrixWorld(true);
    const root = app.fractalRoot || app.scene.getObjectByName('Bronze / impossible recursive highway');
    return root.children.map(group => {
      const mesh = group.children[0]; mesh.computeBoundingBox();
      const box = mesh.boundingBox, e = mesh.matrixWorld.elements;
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const p = [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
        p.forEach((value, axis) => {min[axis] = Math.min(min[axis], value); max[axis] = Math.max(max[axis], value);});
      }
      return {name: group.name, min, max};
    });
  });
  report.enclosedBounds = bounds;
  check('All enclosing lattice bounds preserve the cabin aperture', bounds.length === 20 && bounds.every(box =>
    [...box.min, ...box.max].every(Number.isFinite) && box.min[1] >= -.005 &&
    (box.min[1] >= 8.47 || box.min[0] >= 5.49 || box.max[0] <= -5.49)), bounds);

  const ringChecks = [];
  for (const time of [0, 2, 5, 8, 12, 18, 24]) {
    const sample = await page.evaluate(time => {
      const app = window.__bronzeTest;
      app.setMotion(false); app.setPose(0, 18); app.setTime(time);
      const roads = app.scene.getObjectByName('Highway / nested asphalt cross-sections');
      const markings = app.scene.getObjectByName('Highway / lane markings through the recursion');
      const matrix = roads.matrixWorld.clone(), collisions = [];
      let finite = true;
      for (const mesh of [roads, markings]) for (let index = 0; index < mesh.count; index++) {
        mesh.getMatrixAt(index, matrix);
        const e = matrix.elements;
        finite &&= e.every(Number.isFinite);
        if (mesh !== roads) continue;
        // Separating-axis test between the actual rotated plank and the
        // cabin corridor. A rotated plank's AABB alone overstates intrusion.
        const ux = [e[0] * .5, e[1] * .5], uy = [e[4] * .5, e[5] * .5];
        const axes = [[1, 0], [0, 1], [e[0], e[1]], [e[4], e[5]]];
        const delta = [e[12], e[13] - 1.825];
        const intersects = axes.every(([x, y]) => {
          const length = Math.hypot(x, y); x /= length; y /= length;
          const plankRadius = Math.abs(ux[0] * x + ux[1] * y) + Math.abs(uy[0] * x + uy[1] * y);
          const cabinRadius = 3.8 * Math.abs(x) + 1.175 * Math.abs(y);
          return Math.abs(delta[0] * x + delta[1] * y) < plankRadius + cabinRadius - .001;
        });
        if (intersects) collisions.push(index);
      }
      return {time, engulfment: app.diagnostics().engulfment, finite, roadCount: roads.count, markingCount: markings.count, collisions};
    }, time);
    ringChecks.push(sample);
  }
  report.ringChecks = ringChecks;
  check('Highway matrices stay finite and planks preserve the cabin corridor throughout emergence', ringChecks.every(sample => sample.finite && !sample.collisions.length), ringChecks);

  for (const [mode, instances] of [[3, 8000], [2, 400], [0, 0]]) {
    await page.locator('#mode').selectOption(String(mode));
    await page.waitForTimeout(250);
    const value = await page.evaluate(() => window.__bronzeTest.diagnostics());
    check(`Detail ${mode} has its bounded geometry budget`, value.instances === instances &&
      (mode ? value.highway.foldedSheets === 2 : value.highway.foldedSheets === 0 && value.highway.roadInstances === 0),
    {instances: value.instances, highway: value.highway});
  }

  await page.locator('#mode').selectOption('3');
  await page.locator('#reset').click();
  const replay = await page.evaluate(() => window.__bronzeTest.diagnostics());
  check('Replay resets time and the approach pose', replay.worldTime < .4 && Math.abs(replay.position[0]) < .01 && Math.abs(replay.position[2] - 18) < .4 && replay.engulfment < .02,
    {time: replay.worldTime, position: replay.position, engulfment: replay.engulfment});

  await page.evaluate(() => {
    const app = window.__bronzeTest;
    app.reset(); app.setCruise(false); app.setMotion(false); app.setPose(0, 18);
    document.activeElement?.blur();
  });
  await page.keyboard.down('KeyW'); await page.keyboard.down('KeyA');
  await page.waitForFunction(() => {
    const value = window.__bronzeTest.diagnostics();
    return value.position[2] < 16.5 && value.position[0] < -.025 && value.speed > 1;
  }, null, {timeout: 12000});
  await page.keyboard.up('KeyW'); await page.keyboard.up('KeyA');
  const driven = await page.evaluate(() => window.__bronzeTest.diagnostics());
  report.driven = driven;
  check('Accelerator and steering move the vehicle', driven.position[2] < 17 && driven.position[0] < -.02 && driven.speed > 1,
    {position: driven.position, speed: driven.speed});

  await page.evaluate(() => window.__bronzeTest.setPose(0, 18));
  await page.keyboard.down('KeyS');
  await page.waitForFunction(() => {
    const value = window.__bronzeTest.diagnostics();
    return value.position[2] > 19.2 && value.speed < -1;
  }, null, {timeout: 12000});
  await page.keyboard.up('KeyS');
  const reversed = await page.evaluate(() => window.__bronzeTest.diagnostics());
  report.reversed = reversed;
  check('Brake and reverse move backward from rest', reversed.position[2] > 19 && reversed.speed < -1,
    {position: reversed.position, speed: reversed.speed});

  await page.evaluate(() => {
    const app = window.__bronzeTest;
    app.setPose(0, -70); app.setTime(24); app.setMotion(true);
  });
  for (const mode of [3, 2, 0]) {
    await page.evaluate(mode => window.__bronzeTest.setMode(mode), mode);
    await page.waitForTimeout(800);
    await page.evaluate(() => window.__bronzeTest.stats.reset());
    await page.waitForTimeout(3000);
    const measurement = await page.evaluate(() => window.__bronzeTest.diagnostics());
    report.measurements.push({sampleSeconds: 3, ...measurement});
    check(`Detail ${mode} produces renderer interval samples`, measurement.stats?.sampleCount >= 10 && Number.isFinite(measurement.stats.median) && Number.isFinite(measurement.stats.p95), measurement.stats);
  }
  check('No page errors or console shader errors', report.errors.length === 0, report.errors);
  report.passed = true;
} catch (error) {
  failure = error;
  report.passed = false;
  report.failure = error.stack || String(error);
} finally {
  await fs.writeFile(path.join(directory, 'recursive-report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify({passed: report.passed, checks: report.checks, errors: report.errors, measurements: report.measurements}, null, 2));
if (failure) throw failure;
