import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const directory = path.dirname(fileURLToPath(import.meta.url));
const report = {
  url: 'http://127.0.0.1:5198/experiments/bronze-fractal/',
  scope: 'Desktop headless WebGPU geometry, full vehicle clearance, recursive continuity, controls, and mobile viewport smoke. Frame intervals are not GPU timings or Quest certification.',
  errors: [], checks: [], collisions: [], measurements: [],
};
function check(name, passed, details) {
  report.checks.push({name, passed: Boolean(passed), details});
  assert.ok(passed, `${name}: ${JSON.stringify(details)}`);
}
const browser = await chromium.launch({executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true});
const page = await browser.newPage({viewport: {width: 1440, height: 900}});
function watch(target, label) {
  target.on('pageerror', error => report.errors.push({label, type: 'pageerror', message: error.message}));
  target.on('console', message => {if (message.type() === 'error') report.errors.push({label, type: 'console', message: message.text()});});
}
watch(page, 'desktop');

async function ready(target) {
  await target.goto(report.url);
  await target.waitForFunction(() => window.__bronzeTest?.ready && typeof window.__bronzeTest.setTravel === 'function', null, {timeout: 120000});
  await target.evaluate(() => {const app = window.__bronzeTest; app.setMotion(false); app.setCruise(false);});
}

// Test every rendered solid against the actual vehicle OBB, including lower
// body and front/rear corners. Transform triangles into car space, then use
// Three's independent triangle/box SAT. Bronze GPU cavity motion gets a
// conservative local-space envelope instead of trusting undeformed vertices.
async function collisionSample(target, input) {
  return target.evaluate(({time, travel, x = 0, heading = 0}) => {
    const app = window.__bronzeTest, T = app.math;
    app.setMotion(false); app.setCruise(false);
    app.setPose(x, 18 - travel); app.setHeading(heading); app.setTime(time);
    app.scene.updateMatrixWorld(true);
    const inverseCar = new T.Matrix4().copy(app.rig.matrixWorld).invert();
    const body = new T.Box3(new T.Vector3(-.95, .15, -3), new T.Vector3(.95, 2.1, 2));
    const local = new T.Matrix4(), instance = new T.Matrix4(), combined = new T.Matrix4();
    const box = new T.Box3(), triangle = new T.Triangle();
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    const hits = [];
    let candidates = 0, testedTriangles = 0, testedBoxes = 0;
    function visible(mesh) {for (let node = mesh; node; node = node.parent) if (!node.visible) return false; return true;}
    for (const mesh of app.collisionSurfaces()) {
      if (!mesh.isMesh || !visible(mesh)) continue;
      const geometry = mesh.geometry, position = geometry?.getAttribute('position');
      if (!position) continue;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      local.multiplyMatrices(inverseCar, mesh.matrixWorld);
      const metadata = mesh.userData || {};
      const gpuPadding = Number(metadata.gpuBoundsPadding ?? metadata.collisionPadding ?? 0);
      const bronze = Boolean(metadata.gpuLocalBounds || gpuPadding || geometry.getAttribute('bronzeCell'));
      if (bronze) {
        // The declared bound contains the complete GPU-deformed instanced
        // solid in mesh space. An individual cell can move farther than the
        // entire lattice's added outer extent, so per-cell padding is unsafe.
        let envelope;
        if (metadata.gpuLocalBounds) envelope = new T.Box3(new T.Vector3(...metadata.gpuLocalBounds.min), new T.Vector3(...metadata.gpuLocalBounds.max));
        else {
          if (mesh.isInstancedMesh) {mesh.computeBoundingBox(); envelope = mesh.boundingBox.clone();}
          else envelope = geometry.boundingBox.clone();
          envelope.expandByScalar(Math.max(.14, gpuPadding));
        }
        box.copy(envelope).applyMatrix4(local);
        if (!box.intersectsBox(body)) continue;
        candidates++; testedBoxes++;
        const vertices = [];
        for (const z of [envelope.min.z, envelope.max.z]) for (const y of [envelope.min.y, envelope.max.y]) for (const x of [envelope.min.x, envelope.max.x]) vertices.push(new T.Vector3(x, y, z).applyMatrix4(local));
        const faces = [[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]];
        let intersects = envelope.containsPoint(body.getCenter(a).applyMatrix4(new T.Matrix4().copy(local).invert()));
        for (const face of faces) {
          testedTriangles++;
          triangle.set(vertices[face[0]], vertices[face[1]], vertices[face[2]]);
          if (body.intersectsTriangle(triangle)) {intersects = true; break;}
        }
        if (intersects) hits.push({mesh: mesh.name, kind: 'GPU conservative oriented solid envelope', min: box.min.toArray(), max: box.max.toArray()});
        continue;
      }
      const instanceCount = mesh.isInstancedMesh ? mesh.count : 1;
      // A broad parent envelope rejects distant levels and whole side limbs
      // before examining their individual cells or triangles.
      if (mesh.isInstancedMesh) {
        mesh.computeBoundingBox();
        box.copy(mesh.boundingBox);
        box.applyMatrix4(local);
        if (!box.intersectsBox(body)) continue;
      }
      for (let index = 0; index < instanceCount; index++) {
        if (mesh.isInstancedMesh) {mesh.getMatrixAt(index, instance); combined.multiplyMatrices(local, instance);}
        else combined.copy(local);
        box.copy(geometry.boundingBox).applyMatrix4(combined);
        if (!box.intersectsBox(body)) continue;
        candidates++;
        const indices = geometry.index;
        const count = indices ? indices.count : position.count;
        for (let i = 0; i < count; i += 3) {
          a.fromBufferAttribute(position, indices ? indices.getX(i) : i).applyMatrix4(combined);
          b.fromBufferAttribute(position, indices ? indices.getX(i + 1) : i + 1).applyMatrix4(combined);
          c.fromBufferAttribute(position, indices ? indices.getX(i + 2) : i + 2).applyMatrix4(combined);
          testedTriangles++;
          if (metadata.collisionRole === 'drive-surface' && Math.max(a.y, b.y, c.y) <= .08) continue;
          triangle.set(a, b, c);
          if (body.intersectsTriangle(triangle)) {
            hits.push({mesh: mesh.name, instance: index, triangle: i / 3, kind: 'rendered triangle', vertices: [a.toArray(), b.toArray(), c.toArray()]});
            break;
          }
        }
      }
    }
    const value = app.diagnostics();
    return {time, travel, requestedX: x, requestedHeading: heading, position: value.position,
      heading: value.heading, collision: value.collision, depth: value.recursion.depth,
      candidates, testedTriangles, testedBoxes, hits};
  }, input);
}

let failure;
try {
  await ready(page);
  const baseline = await page.evaluate(() => window.__bronzeTest.diagnostics());
  check('Renderer uses WebGPU with recursive geometry diagnostics', /WebGPU/.test(baseline.backend) && baseline.recursion?.copies?.length >= 5, {backend: baseline.backend, recursion: baseline.recursion});
  check('Collision QA can inspect all rendered solids and math primitives', await page.evaluate(() => Boolean(window.__bronzeTest.math?.Box3 && window.__bronzeTest.collisionSurfaces().length)), null);
  const cycle = baseline.recursion.cycleLength;
  check('Recursion has a finite positive drive cycle', Number.isFinite(cycle) && cycle > 1, cycle);
  await page.evaluate(() => {const app = window.__bronzeTest; app.setTravel(0); app.setTime(24);});
  const copies = await page.evaluate(() => window.__bronzeTest.diagnostics().recursion.copies);
  const scales = copies.map(copy => copy.scale).sort((a, b) => b - a);
  check('Each highway is a smaller geometric copy of its parent', scales.length >= 5 && scales.every(Number.isFinite) && scales.every((scale, index) => !index || Math.abs(scales[index - 1] / scale - 2) < 1e-6), scales);

  const wrap = [];
  for (const sign of [-1, 1]) {
    await page.evaluate(travel => window.__bronzeTest.setTravel(travel), cycle + sign * .0001);
    wrap.push(await page.evaluate(() => window.__bronzeTest.diagnostics()));
  }
  const common = wrap[0].recursion.copies.flatMap(before => {
    const after = wrap[1].recursion.copies.find(copy => copy.logicalDepth === before.logicalDepth);
    if (!after) return [];
    return [{logicalDepth: before.logicalDepth, scaleDifference: Math.abs(before.scale - after.scale),
      positionDifference: Math.hypot(before.x - after.x, before.y - after.y, before.z - after.z)}];
  });
  report.wrap = {before: wrap[0].recursion, after: wrap[1].recursion, common};
  check('Matching highway copies remain continuous when the finite pool recycles', common.length >= 4 && common.every(copy => copy.positionDifference < .02 && copy.scaleDifference < .001), common);
  const joins = wrap[1].recursion.joins;
  if (Array.isArray(joins)) {
    const gaps = joins.map(join => ({...join, gap: Math.hypot(...join.parentExit.map((value, i) => value - join.childEntry[i]))}));
    report.joins = gaps;
    check('Every folded parent road meets its child road', gaps.length >= 3 && gaps.every(join => join.gap < .001), gaps);
  }
  const renderedJoins = await page.evaluate(() => {
    const app = window.__bronzeTest, T = app.math;
    app.scene.updateMatrixWorld(true);
    const roads = app.collisionSurfaces().filter(mesh => mesh.userData.collisionRole === 'drive-surface').map(mesh => {
      let node = mesh;
      while (node && !node.userData.recursionCopy) node = node.parent;
      const position = mesh.geometry.getAttribute('position');
      return {depth: node.userData.recursionCopy.logicalDepth,
        vertices: [0, 1, position.count - 2, position.count - 1].map(index => new T.Vector3().fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld).toArray())};
    }).sort((a, b) => a.depth - b.depth);
    return roads.slice(0, -1).map((road, i) => ({parent: road.depth, child: roads[i + 1].depth,
      gaps: [0, 1].map(edge => Math.hypot(...road.vertices[edge + 2].map((value, axis) => value - roads[i + 1].vertices[edge][axis])))}));
  });
  report.renderedJoins = renderedJoins;
  check('The actual pavement vertices share both road-edge endpoints at every recursive join', renderedJoins.length >= 4 && renderedJoins.every(join => join.gaps.every(gap => gap < .001)), renderedJoins);

  const collisionInputs = [];
  for (const time of [2, 5, 8, 12, 18, 24, 60]) {
    for (const phase of [-.5, 0, .25, .5, .999999, 1.000001, 3.5]) {
      collisionInputs.push({time, travel: cycle * phase});
    }
  }
  for (const time of [2, 8, 18, 60]) for (const phase of [-.5, .5, 1.000001, 4.25]) {
    for (const side of [-1, 1]) collisionInputs.push({time, travel: cycle * phase, x: side * 100, heading: -side * .3});
  }
  for (const input of collisionInputs) {
    const sample = await collisionSample(page, input);
    report.collisions.push(sample);
    assert.equal(sample.hits.length, 0, `Whole-vehicle collision: ${JSON.stringify(sample)}`);
    const footprint = sample.collision;
    assert.ok(footprint.minX >= -3.850001 && footprint.maxX <= 3.850001, `Yawed body left its protected lane: ${JSON.stringify(sample)}`);
  }
  check('Rendered road surfaces and GPU bronze envelopes clear the entire yawed vehicle across all tested phases', true, {samples: report.collisions.length, candidates: report.collisions.reduce((sum, sample) => sum + sample.candidates, 0)});

  const drive = await page.evaluate(cycle => {
    const app = window.__bronzeTest;
    app.reset(); app.setCruise(false); app.setMotion(false); app.setTime(42); app.setTravel(cycle - .03);
    app.setHeading(.1);
    const before = app.diagnostics();
    for (let i = 0; i < 8; i++) app.debugStep(.05, {throttle: 1, steer: 0});
    const after = app.diagnostics();
    let steps = 0, contacts = 0, finite = true;
    while (app.diagnostics().travel < cycle * 11.2 && steps < 6000) {
      app.debugStep(.05, {throttle: 1, steer: 0});
      const value = app.diagnostics();
      finite &&= [...value.position, ...value.renderPosition, value.heading, value.speed, value.worldTime].every(Number.isFinite);
      contacts += Number(value.contact || false); steps++;
    }
    return {before, after, final: app.diagnostics(), steps, contacts, finite};
  }, cycle);
  report.drive = drive;
  check('Crossing a recursion boundary preserves speed, clock and lateral position', drive.after.recursion.depth === drive.before.recursion.depth + 1 && drive.after.speed > drive.before.speed && drive.after.worldTime === drive.before.worldTime && Math.abs(drive.after.position[0] - drive.before.position[0]) < .25, {before: drive.before, after: drive.after});
  check('Driving through more than ten levels never resets the car or clock', drive.finite && drive.final.travel >= cycle * 11.2 && drive.final.worldTime === 42 && drive.final.speed > 10 && Math.abs(drive.final.renderPosition[2]) < .001, {travel: drive.final.travel, depth: drive.final.recursion.depth, speed: drive.final.speed, time: drive.final.worldTime, renderPosition: drive.final.renderPosition, steps: drive.steps});

  const reverse = await page.evaluate(cycle => {
    const app = window.__bronzeTest;
    app.setPose(0, 18); app.setHeading(0); app.setTravel(cycle * .01); app.setTime(43); app.setMotion(false);
    const before = app.diagnostics();
    let steps = 0;
    while (app.diagnostics().travel > -cycle * 2.1 && steps < 6000) {app.debugStep(.05, {throttle: -1, steer: 0}); steps++;}
    return {before, after: app.diagnostics(), steps};
  }, cycle);
  report.reverse = reverse;
  check('Reverse passes back through negative recursion levels without a reset', reverse.after.travel <= -cycle * 2.1 && reverse.after.recursion.depth < 0 && reverse.after.speed < -1 && reverse.after.worldTime === 43, reverse);

  await page.evaluate(() => {const app = window.__bronzeTest; app.reset(); app.setCruise(false); app.setMotion(false); app.setPose(0, 18); document.activeElement?.blur();});
  await page.keyboard.down('KeyW'); await page.keyboard.down('KeyA');
  await page.waitForFunction(() => {const d = window.__bronzeTest.diagnostics(); return d.travel > 1.5 && d.position[0] < -.02;}, null, {timeout: 15000});
  await page.keyboard.up('KeyW'); await page.keyboard.up('KeyA');
  check('Keyboard accelerator and steering still control the drive', await page.evaluate(() => {const d = window.__bronzeTest.diagnostics(); return d.speed > 1 && d.heading > 0 && d.position[0] < -.02;}), null);
  await page.evaluate(() => {const app = window.__bronzeTest; app.setPose(0, 18); app.setTime(24); app.setMotion(true);});
  await page.locator('#motion').click();
  const frozen = await page.evaluate(() => window.__bronzeTest.diagnostics().worldTime);
  await page.waitForTimeout(200);
  check('Freeze geometry pauses the fold clock', await page.evaluate(time => !window.__bronzeTest.diagnostics().motion && window.__bronzeTest.diagnostics().worldTime === time, frozen), frozen);
  await page.locator('#motion').click();
  await page.waitForTimeout(100);
  check('Resume geometry restarts its clock', await page.evaluate(time => window.__bronzeTest.diagnostics().motion && window.__bronzeTest.diagnostics().worldTime > time, frozen), null);

  for (const mode of [3, 2, 0]) {
    await page.locator('#mode').selectOption(String(mode));
    await page.waitForTimeout(500);
    const value = await page.evaluate(() => window.__bronzeTest.diagnostics());
    check(`Detail ${mode} has finite bounded geometry`, Number.isFinite(value.instances) && value.instances <= 16000 && (mode ? value.instances > 0 : value.instances === 0), {instances: value.instances, mode: value.mode});
  }
  await page.locator('#mode').selectOption('3');
  await page.evaluate(cycle => {const app = window.__bronzeTest; app.setMotion(false); app.setCruise(false); app.setPose(0, 18 - cycle * .35); app.setHeading(0); app.setTime(24); app.stats.reset();}, cycle);
  await page.waitForFunction(() => (window.__bronzeTest.stats.summary()?.sampleCount || 0) >= 130, null, {timeout: 30000});
  await page.screenshot({path: path.join(directory, 'endless-highway.png')});
  report.preview = await page.evaluate(() => window.__bronzeTest.diagnostics());
  for (const mode of [3, 2, 0]) {
    await page.evaluate(mode => {const app = window.__bronzeTest; app.setMode(mode); app.setMotion(true);}, mode);
    await page.waitForTimeout(600);
    await page.evaluate(() => window.__bronzeTest.stats.reset());
    await page.waitForTimeout(3000);
    const value = await page.evaluate(() => window.__bronzeTest.diagnostics());
    report.measurements.push({sampleSeconds: 3, ...value});
    check(`Detail ${mode} produces finite frame interval samples`, value.stats.sampleCount >= 10 && Number.isFinite(value.stats.median) && Number.isFinite(value.stats.p95), value.stats);
  }

  const context = await browser.newContext({viewport: {width: 375, height: 812}, deviceScaleFactor: 3, isMobile: true, hasTouch: true});
  const mobile = await context.newPage(); watch(mobile, 'mobile');
  await ready(mobile);
  await mobile.evaluate(cycle => {const app = window.__bronzeTest; app.setPose(0, 18 - cycle * .65); app.setTime(24);}, cycle);
  await mobile.waitForTimeout(700);
  const mobileValue = await mobile.evaluate(() => ({...window.__bronzeTest.diagnostics(), dpr: window.__bronzeTest.renderer.getPixelRatio(), shadows: window.__bronzeTest.renderer.shadowMap.enabled,
    width: innerWidth, documentWidth: document.documentElement.scrollWidth, controls: [...document.querySelectorAll('aside,button,select')].map(node => {const r = node.getBoundingClientRect(); return {left: r.left, right: r.right};})}));
  report.mobile = mobileValue;
  check('Mobile defaults to bounded Light geometry, DPR1 and no shadows', mobileValue.mode === 2 && mobileValue.instances > 0 && mobileValue.instances <= 2000 && mobileValue.dpr === 1 && !mobileValue.shadows, mobileValue);
  check('Mobile controls stay inside the viewport', mobileValue.documentWidth <= mobileValue.width && mobileValue.controls.every(control => control.left >= 0 && control.right <= mobileValue.width + 1), mobileValue.controls);
  const mobileCollision = await collisionSample(mobile, {time: 24, travel: cycle * 1.000001, x: 100, heading: -.3});
  check('Mobile recursive copy clears the full steered vehicle', mobileCollision.hits.length === 0, mobileCollision);
  await mobile.screenshot({path: path.join(directory, 'endless-mobile.png')}); await context.close();
  check('No browser or WebGPU shader errors', report.errors.length === 0, report.errors);
  report.passed = true;
} catch (error) {
  failure = error; report.passed = false; report.failure = error.stack || String(error);
} finally {
  await fs.writeFile(path.join(directory, 'endless-report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify({passed: report.passed, checks: report.checks.map(({name, passed}) => ({name, passed})), errors: report.errors, collisionSamples: report.collisions.length, measurements: report.measurements.map(value => ({mode: value.mode, stats: value.stats}))}, null, 2));
if (failure) throw failure;
