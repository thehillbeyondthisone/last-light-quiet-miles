import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createLiteProfiler, PROFILE_LIMITS, summarizeProfileRecords } from '../src/xr-lite/profiling.js';
import { profileMarkdown, writeProfileReport } from '../tools/quest/report.mjs';

function harness({ enabled = false, fail = false } = {}) {
  let time = 100, failing = fail;
  const listeners = new Map(), sent = [];
  const session = { frameRate: 72, supportedFrameRates: [72, 90], renderState: { baseLayer: { framebufferWidth: 2000, framebufferHeight: 1000 } } };
  const renderer = {
    xr: { isPresenting: false, addEventListener: (name, listener) => listeners.set(name, listener), getSession: () => session },
    info: { render: { drawCalls: 53, triangles: 20000 } },
  };
  const profiler = createLiteProfiler({ renderer, enabled, clock: () => time, getSettings: () => ({ detail: 'comfort', route: 'highway' }), getDiagnostics: () => ({ edition: 'XR Lite / Quest 3', xr: { presenting: renderer.xr.isPresenting } }), transport: async (url, options) => {
    if (failing) throw new Error('USB disconnected');
    sent.push({ url, record: JSON.parse(options.body), keepalive: options.keepalive });
    return { ok: true };
  } });
  return {
    profiler, sent, renderer,
    setFail: value => failing = value,
    advance: milliseconds => time += milliseconds,
    emit(name) { renderer.xr.isPresenting = name === 'sessionstart'; listeners.get(name)?.(); },
    frame(options = {}) { time += options.intervalMs ?? 1000 / 72; profiler.frame({ time, intervalMs: 1000 / 72, cpuMs: 2, presenting: renderer.xr.isPresenting, visible: true, sessionFrameRate: renderer.xr.isPresenting ? 72 : null, ...options }); },
  };
}

test('profiling is dormant until explicitly started and records safe IDs and settings', async () => {
  const h = harness();
  h.frame(); await h.profiler.flush();
  assert.equal(h.profiler.status().totalFrames, 0);
  assert.equal(h.sent.length, 0);
  const status = h.profiler.start({ label: 'Coast baseline' });
  assert.match(status.id, /^[A-Za-z0-9_-]+$/);
  assert.equal(status.recording, true);
  h.frame();
  await h.profiler.stop();
  const records = h.sent.map(item => item.record);
  assert.deepEqual(records.map(record => record.type), ['header', 'chunk', 'end']);
  assert.ok(h.sent.every(item => item.keepalive === false), 'ordinary uploads never consume the keepalive quota');
  assert.deepEqual(records.map(record => record.sequence), [0, 1, 2]);
  assert.equal(records[0].settings.route, 'highway');
  assert.equal(records[0].label, 'Coast baseline');
  assert.equal(records[1].samples[0].calls, 53);
  assert.equal(records[1].samples[0].triangles, 20000);
  assert.equal(h.profiler.status().queuedRecords, 0);
  h.profiler.start(); await h.profiler.stop();
  assert.equal(h.sent[3].record.sequence, 0, 'sequence resets for a new capture');
});

test('warmup restarts on XR entry, desktop/hidden samples do not contaminate XR steady measurements', async () => {
  const h = harness({ enabled: true });
  h.frame({ intervalMs: 16.67, cpuMs: 12 });
  h.advance(20000); // Time before Enter VR must not consume the XR warmup window.
  h.emit('sessionstart');
  h.frame({ intervalMs: 40, cpuMs: 20 });
  h.advance(10000);
  h.frame({ intervalMs: 1000 / 72, cpuMs: 2 });
  h.frame({ intervalMs: 1000 / 36, cpuMs: 3 });
  h.frame({ intervalMs: 1000, cpuMs: 900, visible: false });
  h.profiler.mark('Tunnel exit');
  h.emit('sessionend');
  h.frame({ intervalMs: 16.67, cpuMs: 15 });
  h.emit('sessionstart');
  h.frame({ intervalMs: 50, cpuMs: 21 });
  const report = await h.profiler.stop();
  assert.equal(report.xrSteady.frames, 2);
  assert.equal(report.xrWarmup.frames, 2);
  assert.equal(report.desktopVisible.frames, 2);
  assert.equal(report.hiddenFrames, 1);
  assert.equal(report.xrSteady.jsCpuMs.p95, 3);
  assert.equal(report.xrSteady.intervalMs.p99, 27.778);
  assert.equal(report.xrSteady.estimatedMissingCallbacks, 1);
  assert.equal(report.xrSteady.longIntervalPercent, 50);
  assert.equal(report.sessions.length, 2);
  assert.equal(report.markers[0].detail.label, 'Tunnel exit');
  const diskReport = summarizeProfileRecords(h.sent.map(item => item.record));
  assert.equal(diskReport.xrSteady.frames, 2);
  assert.equal(diskReport.markers.length, 1);
  assert.match(diskReport.note, /not GPU timings/);
});

test('an unreported XR refresh rate stays unknown instead of being inferred from the target', async () => {
  const h = harness();
  h.profiler.start({ warmupSeconds: 0 }); h.emit('sessionstart');
  h.frame({ intervalMs: 40, sessionFrameRate: null });
  const report = await h.profiler.stop();
  assert.deepEqual(report.xrVisible.reportedFrameRates, []);
  assert.equal(report.xrVisible.estimatedMissingCallbacks, null);
  assert.equal(report.xrVisible.longIntervalPercent, null);
  assert.equal(report.xrVisible.intervalMs.p50, 40);
});

test('a USB/server outage keeps bounded queued data and retries in original order after reconnect', async () => {
  const h = harness({ fail: true });
  h.profiler.start({ warmupSeconds: 0 }); h.emit('sessionstart');
  for (let batch = 0; batch < PROFILE_LIMITS.queuedRecords + 3; batch++) {
    for (let frame = 0; frame < PROFILE_LIMITS.batchFrames; frame++) h.frame();
    await h.profiler.flush();
  }
  assert.ok(h.profiler.status().queuedRecords <= PROFILE_LIMITS.queuedRecords);
  assert.ok(h.profiler.status().droppedRecords > 0);
  assert.ok(h.profiler.status().uploadFailures > 0);
  h.setFail(false);
  await h.profiler.stop();
  assert.equal(h.profiler.status().queuedRecords, 0);
  assert.equal(h.sent[0].record.type, 'header');
  assert.equal(h.sent.at(-1).record.type, 'end');
  const times = h.sent.filter(item => item.record.type === 'chunk').map(item => item.record.samples[0]?.t).filter(Number.isFinite);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
});

test('in-memory history remains bounded and summary identifies its retained window', async () => {
  const h = harness({ fail: true });
  h.profiler.start({ warmupSeconds: 0 }); h.emit('sessionstart');
  for (let frame = 0; frame < PROFILE_LIMITS.retainedFrames + 3; frame++) {
    h.frame();
    if (frame % PROFILE_LIMITS.batchFrames === 0) await h.profiler.flush();
  }
  const status = h.profiler.status();
  assert.equal(status.retainedFrames, PROFILE_LIMITS.retainedFrames);
  assert.equal(status.droppedHistoryFrames, 3);
  const report = await h.profiler.stop();
  assert.equal(report.recordedFrames, PROFILE_LIMITS.retainedFrames);
  assert.equal(report.transport.totalFrames, PROFILE_LIMITS.retainedFrames + 3);
  assert.equal(report.coverage.source, 'in-memory-ring');
  assert.equal(report.coverage.analyzedFrames, PROFILE_LIMITS.retainedFrames);
  assert.equal(report.coverage.totalRecordedFrames, PROFILE_LIMITS.retainedFrames + 3);
  assert.equal(report.coverage.complete, false);
  assert.match(profileMarkdown(report), /bounded in-memory history/);
});

test('ACK-loss retries keep identical sequence payloads and offline reports deduplicate them', async () => {
  const attempts = [];
  let failAck = true, time = 0;
  const profiler = createLiteProfiler({ clock: () => time, transport: async (_url, options) => {
    attempts.push(JSON.parse(options.body));
    if (failAck) throw new Error('Server saved the record but the USB connection lost its ACK');
    return { ok: true };
  } });
  profiler.start({ warmupSeconds: 0 });
  // Let the first header request fail before another flush retries it.
  await profiler.flush();
  time = 20; profiler.frame({ intervalMs: 20, cpuMs: 1, presenting: true, sessionFrameRate: 72 });
  failAck = false;
  const report = await profiler.stop();
  const headers = attempts.filter(record => record.type === 'header');
  assert.ok(headers.length >= 2);
  assert.ok(headers.every(record => record.sequence === 0));
  assert.ok(headers.every(record => JSON.stringify(record) === JSON.stringify(headers[0])), 'header payload never mutates after first send');
  assert.deepEqual(attempts.filter(record => record.type !== 'header').map(record => record.sequence), [1, 2]);
  const diskReport = summarizeProfileRecords(attempts);
  assert.equal(diskReport.recordedFrames, 1);
  assert.equal(diskReport.coverage.complete, true);
  assert.equal(report.coverage.source, 'in-memory-ring');
  const originalChunk = attempts.find(record => record.type === 'chunk');
  assert.throws(() => summarizeProfileRecords([...attempts, { ...originalChunk, reason: 'conflict' }]), /Conflicting profile record sequence/);
});

test('ordinary uploads consume response streams before sending another queued record', async () => {
  const order = [];
  let time = 0;
  const profiler = createLiteProfiler({ clock: () => time, transport: async (_url, options) => {
    const record = JSON.parse(options.body);
    assert.equal(options.keepalive, false);
    order.push(`request:${record.sequence}`);
    return { ok: true, text: async () => { order.push(`consumed:${record.sequence}`); return '{}'; } };
  } });
  profiler.start();
  time = 20; profiler.frame({ intervalMs: 20, cpuMs: 1 });
  await profiler.stop();
  assert.deepEqual(order, ['request:0', 'consumed:0', 'request:1', 'consumed:1', 'request:2', 'consumed:2']);
});

test('pagehide uses a bounded aggregate UTF-8 keepalive budget, leaving excess records queued', async () => {
  let failing = true, time = 0;
  const requests = [];
  const profiler = createLiteProfiler({ clock: () => time, transport: async (_url, options) => {
    if (failing) throw new Error('offline');
    requests.push(options);
    return { ok: true, text: async () => '{}' };
  } });
  profiler.start();
  await profiler.flush();
  // Non-ASCII marker text makes UTF-8 body bytes exceed JS string length.
  // Multiple buffered chunks would exceed the aggregate keepalive allowance.
  for (let chunk = 0; chunk < 3; chunk++) {
    for (let event = 0; event < 80; event++) profiler.mark('雪'.repeat(100));
    time += 20; profiler.frame({ intervalMs: 20, cpuMs: 1 });
    await profiler.flush();
  }
  failing = false;
  await profiler.flush('pagehide');
  assert.ok(requests.length >= 1);
  assert.ok(requests.every(options => options.keepalive === true));
  const bytes = requests.reduce((sum, options) => sum + new TextEncoder().encode(options.body).byteLength, 0);
  assert.ok(bytes <= PROFILE_LIMITS.pagehideBytes, `pagehide sent ${bytes} bytes`);
  assert.ok(profiler.status().queuedRecords > 0, 'unspent records remain queued instead of exceeding the quota');
  requests.length = 0;
  await profiler.stop();
  assert.ok(requests.every(options => options.keepalive === false));
  assert.equal(profiler.status().queuedRecords, 0);
});

test('uploaded reports analyze a full capture even when the browser ring evicted older frames', () => {
  const id = 'whole-upload';
  const samples = Array.from({ length: PROFILE_LIMITS.retainedFrames + 1 }, (_, index) => ({ t: index * 14, intervalMs: 14, cpuMs: 2, presenting: 1, visible: 1, sessionFrameRate: 72, warmup: 0 }));
  const report = summarizeProfileRecords([
    { schemaVersion: 1, type: 'header', id, sequence: 0, label: 'Warm-device run', warmupSeconds: 0 },
    { schemaVersion: 1, type: 'chunk', id, sequence: 1, samples, events: [] },
    { schemaVersion: 1, type: 'end', id, sequence: 2, endedAt: '2026-10-26T00:00:00Z', transport: { totalFrames: samples.length, droppedHistoryFrames: 1, droppedRecords: 0 } },
  ]);
  assert.equal(report.xrSteady.frames, samples.length);
  assert.equal(report.coverage.source, 'uploaded-records');
  assert.equal(report.coverage.historyFramesEvicted, 1);
  assert.equal(report.coverage.complete, true);
  assert.match(profileMarkdown(report), /full frame coverage: yes/);
});

test('report CLI writes matching JSON/Markdown and marks incomplete captures honestly', async () => {
  const h = harness();
  h.profiler.start({ warmupSeconds: 0 }); h.emit('sessionstart'); h.frame();
  await h.profiler.flush();
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'xr-lite-profiler-'));
  try {
    const file = path.join(directory, 'capture.ndjson');
    await fs.writeFile(file, h.sent.map(item => JSON.stringify(item.record)).join('\n') + '\n');
    const result = await writeProfileReport(file);
    assert.equal(result.report.xrSteady.frames, 1);
    assert.match(result.markdown, /No end record/);
    assert.equal(JSON.parse(await fs.readFile(result.jsonFile, 'utf8')).id, h.profiler.status().id);
    assert.match(await fs.readFile(result.markdownFile, 'utf8'), /not GPU timings/);
    assert.match(profileMarkdown(result.report), /OVR Metrics/);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
  await h.profiler.stop();
});

test('invalid clock samples and unsafe warmup configuration are rejected', async () => {
  const h = harness();
  assert.throws(() => h.profiler.start({ warmupSeconds: -1 }), /warmupSeconds/);
  h.profiler.start();
  h.frame({ intervalMs: 0 }); h.frame({ intervalMs: NaN }); h.frame({ cpuMs: Infinity });
  assert.equal(h.profiler.status().totalFrames, 0);
  await h.profiler.stop();
});
