import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createNightDriveServer} from '../serve.mjs';
import {createLauncherManager} from '../tools/launcher/jobs.mjs';

const root = process.cwd();
const commands = [], errors = [], failedRequests = [], checks = [];
let releaseBuild;
const buildGate = new Promise(resolve => { releaseBuild = resolve; });
let firstBuild = true;
const manager = createLauncherManager({root, runCommand:async (command, {onOutput}) => {
  commands.push(command.label);
  onOutput(`Running ${command.label}\n`);
  if (command.label === 'npm run build' && firstBuild) { firstBuild = false; await buildGate; }
  if (command.label === 'node tools/quest/connect.mjs connect') throw new Error('Quest USB debugging is awaiting authorization.');
}});
const server = createNightDriveServer({root, launcherManager:manager});
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  const candidates = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
  let executablePath;
  for (const candidate of candidates) { try { await fs.access(candidate); executablePath = candidate; break; } catch {} }
  if (!executablePath) throw new Error('Set CHROME_PATH to an installed Chrome or Edge browser.');
  browser = await chromium.launch({executablePath, headless:true, chromiumSandbox:true, ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
  const context = await browser.newContext({viewport:{width:1440, height:1080}});
  const page = await context.newPage();
  const scripts = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => failedRequests.push({url:request.url(), error:request.failure()?.errorText}));
  page.on('request', request => { if (request.resourceType() === 'script') scripts.push(request.url()); });
  await page.goto(`${base}/launcher.html`);
  await page.getByText('Local server ready', {exact:true}).waitFor();
  await page.locator('#drive-image').evaluate(image => image.decode());
  assert.match(await page.title(), /After Hours/);
  assert.equal(await page.locator('canvas').count(), 0);
  assert.equal(scripts.some(url => /three-|cockpit-|butterchurn/.test(url)), false);
  await page.screenshot({path:'evidence/launcher-desktop.png', fullPage:true});
  checks.push('production launcher loads without the game renderer or runtime bundles');

  for (const [key, destination] of [['nsane','/?drive=nsane'], ['coast','/?scene=journey'], ['east-port','/?scene=east-port'], ['yokohama','/?scene=yokohama'], ['upstream','/?scene=upstream']]) {
    if(key==='east-port'){
      assert.equal(await page.locator('[data-preset="east-port"]').isVisible(),false);
      await page.locator('#route-archive summary').click();
    }
    await page.locator(`[data-preset="${key}"]`).click();
    assert.equal(await page.locator('#launch-drive').getAttribute('href'), destination+'&car=master');
    const bridge=page.locator('#launch-bridge');
    const shops=page.locator('#launch-shops');
    assert.equal(await bridge.isVisible(),key==='yokohama');
    assert.equal(await shops.isVisible(),key==='yokohama');
    if(key==='yokohama'){
      assert.equal(await shops.evaluate(link=>link.href),base+destination+'&car=master&start=kaigan-dori');
      assert.equal(await bridge.evaluate(link=>link.href),base+destination+'&car=master&start=international-bridge');
      await page.locator('#drive-car').selectOption('original');
      assert.equal(await bridge.evaluate(link=>link.href),base+destination+'&start=international-bridge');
      assert.equal(await shops.evaluate(link=>link.href),base+destination+'&start=kaigan-dori');
      await page.locator('#drive-car').selectOption('master');
    }
    assert.equal(await page.locator('[data-preset][aria-pressed="true"]').count(), 1);
    assert.equal(await page.locator(`[data-preset="${key}"]`).getAttribute('aria-pressed'), 'true');
    await page.locator('#drive-image').evaluate(image => image.decode());
    const response = await fetch(`${base}${destination}`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /id="startup-status"/);
  }
  await page.reload();
  await page.getByText('Local server ready', {exact:true}).waitFor();
  assert.ok(await page.locator('[data-preset=upstream]').isVisible());
  assert.equal(await page.locator('[data-preset="upstream"]').getAttribute('aria-pressed'), 'true');
  await page.locator('#drive-car').selectOption('original');
  assert.equal(await page.locator('#launch-drive').getAttribute('href'),'/?scene=upstream');
  await page.reload();
  await page.getByText('Local server ready', {exact:true}).waitFor();
  assert.equal(await page.locator('#drive-car').inputValue(),'original');
  await page.locator('#drive-car').selectOption('master');
  assert.equal(await page.locator('#launch-drive').getAttribute('href'),'/?scene=upstream&car=master');
  checks.push('rebuilt car and original cabin selection persists and follows the chosen drive');
  assert.equal((await fetch(`${base}/materials.html`)).status, 200);
  assert.equal(await page.locator('.material-tool').getAttribute('href'), '/materials.html');
  checks.push('all five drive destinations, their images, saved selection and Materials Lab resolve');

  await page.getByRole('link', {name:'Explore the route atlas'}).click();
  await page.waitForURL(`${base}/drive-atlas.html`);
  assert.match(await page.title(), /atlas/i);
  await page.locator('#atlas-content .map-image').evaluate(image=>image.decode());
  await page.goBack();
  await page.getByText('Local server ready', {exact:true}).waitFor();
  assert.equal(await page.locator('[data-preset="upstream"]').getAttribute('aria-pressed'), 'true');
  checks.push('route atlas opens from the launcher and returning preserves the selected drive');

  // Hold a pre-action response while the POST accepts a new job. It must not
  // unlock navigation or overwrite the running job when it finally arrives.
  let releaseStale, capturedStale;
  const staleGate = new Promise(resolve => { releaseStale = resolve; });
  const captured = new Promise(resolve => { capturedStale = resolve; });
  const statusEndpoint = `${base}/api/launcher/status`;
  const holdStatus = async route => {
    const response = await route.fetch();
    const body = await response.text();
    capturedStale();
    await staleGate;
    await route.fulfill({response, body});
  };
  await page.route(statusEndpoint, holdStatus);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await captured;
  await page.locator('[data-action="build"]').click();
  await page.getByText('Rebuild in progress. You can follow the activity log below.', {exact:true}).waitFor();
  const staleResponse = page.waitForResponse(statusEndpoint);
  releaseStale();
  await staleResponse;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.unroute(statusEndpoint, holdStatus);
  await page.getByText('Local tools working', {exact:true}).waitFor();
  assert.equal(await page.locator('#connect-quest').isDisabled(), true);
  assert.equal(await page.locator('[data-action="build"]').isDisabled(), true);
  await page.locator('#launch-drive').evaluate(link => link.click());
  assert.equal(page.url(), `${base}/launcher.html`);
  assert.equal(commands.length, 1);
  releaseBuild();
  await page.getByText('Build ready. Choose your drive and enter the night.', {exact:true}).waitFor();
  assert.equal(await page.locator('#connect-quest').isEnabled(), true);
  assert.equal(await page.locator('#launch-drive').getAttribute('aria-disabled'), null);
  checks.push('rebuild action blocks duplicate actions/navigation, ignores an older in-flight status response, and releases controls after success');

  await page.locator('#connect-quest').click();
  await page.getByText('Full Z31 connection ready. In Quest Browser, sit facing forward and choose Enter VR.', {exact:true}).waitFor();
  assert.deepEqual(commands.slice(1), ['npm run build', 'node tools/quest/full.mjs connect', 'node tools/quest/full.mjs reload']);
  await page.locator('#quest-mode').selectOption('quest-lite');
  await page.locator('#connect-quest').click();
  await page.getByText('XR Lite connection failed. Quest USB debugging is awaiting authorization.', {exact:true}).waitFor();
  assert.match(await page.locator('#job-output').innerText(), /awaiting authorization/);
  assert.equal(await page.locator('#job-details').getAttribute('open'), '');
  assert.equal(await page.locator('#connect-quest').isEnabled(), true);
  checks.push('Full Quest preserves build/connect/reload; Lite connection failure surfaces useful output and allows retry (stubbed commands)');
  await page.screenshot({path:'evidence/launcher-activity.png', fullPage:true});

  await page.locator('[data-preset="nsane"]').click();
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({width, height:844});
    const dimensions = await page.evaluate(() => ({content:document.documentElement.scrollWidth, viewport:innerWidth}));
    assert.ok(dimensions.content <= dimensions.viewport, `No horizontal overflow at ${width}px`);
    for (const selector of ['#launch-drive', '#connect-quest', '#quest-mode']) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box.width > 50 && box.x >= 0 && box.x + box.width <= width, `${selector} is usable at ${width}px`);
    }
    if (width === 390) await page.screenshot({path:'evidence/launcher-mobile.png', fullPage:true});
  }
  checks.push('1024, 768, 390 and 320px layouts keep primary controls accessible with no horizontal overflow');

  const offline = await context.newPage();
  offline.on('pageerror', error => errors.push(error.message));
  await offline.route('**/api/launcher/status', route => route.fulfill({status:404, contentType:'application/json', body:'{}'}));
  await offline.goto(`${base}/launcher.html`);
  await offline.getByText('Local tools offline', {exact:true}).waitFor();
  assert.equal(await offline.locator('#connect-quest').isDisabled(), true);
  assert.equal(await offline.locator('#launch-drive').getAttribute('aria-disabled'), null);
  assert.match(await offline.locator('#action-status').innerText(), /npm start/);
  checks.push('static or older hosts keep desktop routes usable and explain how to enable USB/build controls');
  assert.deepEqual(errors, []);
  assert.deepEqual(failedRequests, []);
  const result = {testedAt:new Date().toISOString(), checks, errors, failedRequests, limitations:['Quest commands were stubbed. No hardware connection or headset performance was tested.', 'Drive entry HTML and destination mapping were checked; full driving/rendering regressions are outside this launcher test.']};
  await fs.writeFile(path.join(root, 'evidence/launcher-tests.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally {
  releaseBuild();
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
