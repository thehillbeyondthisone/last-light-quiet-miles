// Opt-in browser-side telemetry. XR cadence and JS callback work are not GPU or
// compositor timings. Typed buffers keep recording allocations out of the frame loop.
export const PROFILE_SCHEMA_VERSION = 1;
export const PROFILE_LIMITS = Object.freeze({ retainedFrames: 65536, batchFrames: 256, queuedRecords: 24, events: 256, eventHistory: 2048, flushMs: 5000, pagehideBytes: 60000 });
const COLUMNS = ['t', 'intervalMs', 'cpuMs', 'presenting', 'visible', 'sessionFrameRate', 'session', 'warmup', 'calls', 'triangles'];
const NOTE = 'XR callback intervals and JavaScript loop CPU work only. These are not GPU timings, compositor-delivered FPS, reprojection counts, or a comfort assessment.';
const round = value => Math.round(value * 1000) / 1000;
const positive = value => Number.isFinite(value) && value > 0;

function percentile(values, fraction) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  return round(values[Math.max(0, Math.ceil(values.length * fraction) - 1)]);
}

function sampleStats(samples) {
  const intervals = [], cpu = [], draws = [], triangles = [];
  let observedMs = 0, longIntervals = 0, estimatedMissingCallbacks = 0, rateKnownFrames = 0;
  const rates = new Set();
  for (const sample of samples) {
    if (!positive(sample.intervalMs)) continue;
    intervals.push(sample.intervalMs);
    observedMs += sample.intervalMs;
    if (Number.isFinite(sample.cpuMs) && sample.cpuMs >= 0) cpu.push(sample.cpuMs);
    if (Number.isFinite(sample.calls)) draws.push(sample.calls);
    if (Number.isFinite(sample.triangles)) triangles.push(sample.triangles);
    // A missing callback estimate is only possible when the XR session reports its rate.
    // Never substitute the requested rate or a desktop monitor cadence.
    if (positive(sample.sessionFrameRate)) {
      rateKnownFrames++;
      rates.add(sample.sessionFrameRate);
      const ratio = sample.intervalMs * sample.sessionFrameRate / 1000;
      if (ratio > 1.5) longIntervals++;
      estimatedMissingCallbacks += Math.max(0, Math.round(ratio) - 1);
    }
  }
  const distribution = values => ({ p50: percentile([...values], .5), p95: percentile([...values], .95), p99: percentile([...values], .99), max: values.length ? round(values.reduce((a, b) => Math.max(a, b), 0)) : null });
  return {
    frames: intervals.length,
    observedSeconds: round(observedMs / 1000),
    callbackHz: observedMs ? round(intervals.length * 1000 / observedMs) : null,
    reportedFrameRates: [...rates].sort((a, b) => a - b),
    rateKnownFrames,
    intervalMs: distribution(intervals),
    jsCpuMs: distribution(cpu),
    calls: distribution(draws),
    triangles: distribution(triangles),
    longIntervals: rates.size ? longIntervals : null,
    estimatedMissingCallbacks: rates.size ? estimatedMissingCallbacks : null,
    longIntervalPercent: rateKnownFrames ? round(longIntervals * 100 / rateKnownFrames) : null,
  };
}

export function summarizeProfileRecords(records) {
  const header = records.find(record => record.type === 'header');
  if (!header || header.schemaVersion !== PROFILE_SCHEMA_VERSION) throw new Error('Expected an XR Lite schemaVersion 1 profile header.');
  const matching = [], sequences = new Map();
  for (const record of records) {
    if (record.id !== header.id) continue;
    if (Number.isSafeInteger(record.sequence)) {
      const payload = JSON.stringify(record), previous = sequences.get(record.sequence);
      if (previous !== undefined) {
        if (previous !== payload) throw new Error(`Conflicting profile record sequence ${record.sequence}.`);
        continue;
      }
      sequences.set(record.sequence, payload);
    }
    matching.push(record);
  }
  const chunks = matching.filter(record => record.type === 'chunk');
  const samples = chunks.flatMap(record => record.samples || []);
  const events = chunks.flatMap(record => record.events || []);
  const xrVisible = samples.filter(sample => sample.presenting && sample.visible);
  const steady = xrVisible.filter(sample => !sample.warmup);
  const end = matching.findLast(record => record.type === 'end');
  const memoryOnly = Boolean(end?.transport?.inMemorySummaryOnly);
  const totalRecordedFrames = Number.isSafeInteger(end?.transport?.totalFrames) ? end.transport.totalFrames : null;
  const coverage = {
    source: memoryOnly ? 'in-memory-ring' : 'uploaded-records',
    analyzedFrames: samples.length,
    totalRecordedFrames,
    historyFramesEvicted: end?.transport?.droppedHistoryFrames ?? null,
    complete: Boolean(end?.endedAt) && totalRecordedFrames !== null && samples.length === totalRecordedFrames,
    firstSampleMs: samples[0]?.t ?? null,
    lastSampleMs: samples.at(-1)?.t ?? null,
    note: memoryOnly
      ? 'This summary analyzes only the bounded in-memory history (up to 65536 latest frames). Use the NDJSON report for the full uploaded capture; history eviction does not delete frames already uploaded.'
      : 'This summary analyzes all samples present in the uploaded NDJSON records. Complete frame coverage requires an end record and an analyzed frame count matching the recorder total.',
  };
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    id: header.id,
    label: header.label,
    startedAt: header.startedAt,
    endedAt: end?.endedAt || null,
    note: NOTE,
    missingCallbackDefinition: 'Intervals greater than 1.5 times the reported XR frame period; estimated missing callbacks are rounded interval/frame-period minus one. This is not a count of compositor-dropped frames.',
    environment: header.environment,
    settings: header.settings,
    diagnosticsAtStart: header.diagnostics,
    latestSnapshot: chunks.findLast(record => record.snapshot)?.snapshot || null,
    warmupSeconds: header.warmupSeconds,
    recordedFrames: samples.length,
    coverage,
    xrVisible: sampleStats(xrVisible),
    xrWarmup: sampleStats(xrVisible.filter(sample => sample.warmup)),
    xrSteady: sampleStats(steady),
    desktopVisible: sampleStats(samples.filter(sample => !sample.presenting && sample.visible)),
    hiddenFrames: samples.filter(sample => !sample.visible).length,
    sessions: events.filter(event => event.type === 'sessionstart'),
    markers: events.filter(event => event.type === 'marker'),
    errors: events.filter(event => event.type === 'error' || event.type === 'unhandledrejection' || event.type === 'webglcontextlost'),
    transport: end?.transport || null,
  };
}

function environment(renderer) {
  let gpu = null;
  try {
    const gl = renderer?.getContext?.();
    const extension = gl?.getExtension?.('WEBGL_debug_renderer_info');
    gpu = extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : gl?.getParameter?.(gl.RENDERER);
  } catch { /* Optional debug extension is not always exposed. */ }
  return {
    userAgent: globalThis.navigator?.userAgent || null,
    url: globalThis.location?.href || null,
    secureContext: globalThis.isSecureContext ?? null,
    hardwareConcurrency: globalThis.navigator?.hardwareConcurrency || null,
    deviceMemoryGb: globalThis.navigator?.deviceMemory || null,
    gpu,
  };
}

function sessionInfo(renderer) {
  const session = renderer?.xr?.getSession?.();
  const layer = session?.renderState?.baseLayer;
  return {
    frameRate: session?.frameRate || null,
    supportedFrameRates: session?.supportedFrameRates ? Array.from(session.supportedFrameRates) : null,
    enabledFeatures: session?.enabledFeatures ? Array.from(session.enabledFeatures) : null,
    framebuffer: layer ? [layer.framebufferWidth, layer.framebufferHeight] : null,
  };
}

export function createLiteProfiler({ renderer, getDiagnostics = () => ({}), getSettings = () => ({}), endpoint = '/__quest/profile', enabled = false, clock = () => performance.now(), transport = (...args) => fetch(...args) } = {}) {
  const width = COLUMNS.length;
  // Normal visitors pay no recording-buffer allocation. Allocate only on opt-in.
  let history = null, batch = null;
  let recording = false, id = null, header = null, started = 0, endedAt = null, durationMs = 0, nextSequence = 0;
  let retained = 0, cursor = 0, batchCount = 0, totalFrames = 0, droppedFrames = 0;
  let events = [], eventHistory = [], pending = [], sending = null;
  let lastFlush = 0, session = 0, sessionStarted = 0, warmupMs = 10000;
  let uploadFailures = 0, uploadedRecords = 0, droppedRecords = 0, droppedEvents = 0, lastError = null;

  const elapsed = () => round(clock() - started);
  const safeSnapshot = fn => { try { return JSON.parse(JSON.stringify(fn())); } catch (error) { return { error: String(error.message || error) }; } };
  const rowAt = (data, index) => Object.fromEntries(COLUMNS.map((key, offset) => [key, round(data[index * width + offset])]));

  function status() {
    return {
      recording, id, label: header?.label || null, startedAt: header?.startedAt || null,
      elapsedSeconds: id ? round((recording ? clock() - started : durationMs) / 1000) : 0,
      totalFrames, retainedFrames: retained, droppedHistoryFrames: droppedFrames, bufferedFrames: batchCount,
      queuedRecords: pending.length, uploadedRecords, uploadFailures, droppedRecords, droppedEvents,
      lastError, endpoint, note: NOTE,
    };
  }

  function queue(record) {
    if (pending.length >= PROFILE_LIMITS.queuedRecords) {
      // Preserve the header; a retry after a disconnect must still be identifiable.
      const index = pending.findIndex(item => item.type === 'chunk');
      if (index < 0) return;
      pending.splice(index, 1); droppedRecords++;
    }
    // The same immutable record is retried after connection/ACK failures so the
    // loopback receiver can deduplicate id + sequence without losing samples.
    record.sequence = nextSequence++;
    pending.push(record);
  }

  async function drain({ pagehide = false } = {}) {
    if (sending) return sending;
    const run = async () => {
      let keepaliveBytes = 0;
      while (pending.length) {
        const record = pending[0];
        const body = JSON.stringify(record) + '\n';
        // Keepalive has an aggregate ~64 KiB browser budget, not a per-request
        // limit. Ordinary uploads must never consume it. During pagehide, spend
        // at most 60,000 UTF-8 bytes across this entire final drain.
        if (pagehide) {
          const bytes = new TextEncoder().encode(body).byteLength;
          if (bytes + keepaliveBytes > PROFILE_LIMITS.pagehideBytes) break;
          keepaliveBytes += bytes;
        }
        try {
          const response = await transport(`${endpoint}?id=${encodeURIComponent(record.id)}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
            keepalive: pagehide,
            signal: globalThis.AbortSignal?.timeout?.(5000),
          });
          // Release the response stream before attempting another batch; simply
          // checking status leaves browser connection/request resources retained.
          if (typeof response.text === 'function') await response.text();
          if (!response.ok) throw new Error(`Profile upload HTTP ${response.status}`);
          // A saturated queue may have evicted this in-flight chunk.
          const index = pending.indexOf(record);
          if (index >= 0) pending.splice(index, 1);
          uploadedRecords++; lastError = null;
        } catch (error) {
          uploadFailures++; lastError = String(error.message || error);
          break; // Retry on the next periodic flush; never busy-loop while unplugged.
        }
      }
    };
    sending = run();
    try { await sending; } finally { sending = null; }
  }

  function event(type, detail = {}) {
    if (!recording) return;
    if (events.length === PROFILE_LIMITS.events) { events.shift(); droppedEvents++; }
    const item = { t: elapsed(), type: String(type).slice(0, 100), detail: safeSnapshot(() => detail) };
    events.push(item);
    if (eventHistory.length === PROFILE_LIMITS.eventHistory) eventHistory.shift();
    eventHistory.push(item);
  }

  function makeChunk(reason) {
    if (!batchCount && !events.length) return;
    const samples = Array.from({ length: batchCount }, (_, index) => rowAt(batch, index));
    queue({ schemaVersion: PROFILE_SCHEMA_VERSION, type: 'chunk', id, reason, at: elapsed(), samples, events, snapshot: { settings: safeSnapshot(getSettings), diagnostics: safeSnapshot(getDiagnostics) } });
    batchCount = 0; events = []; lastFlush = clock();
  }

  async function flush(reason = 'manual') {
    if (!id) return status();
    makeChunk(reason);
    await drain({ pagehide: reason === 'pagehide' });
    return status();
  }

  function onSessionStart() {
    if (!recording) return;
    session++; sessionStarted = clock();
    event('sessionstart', { session, settings: safeSnapshot(getSettings), ...sessionInfo(renderer) });
  }

  function start({ label = 'Quest XR Lite', warmupSeconds = 10 } = {}) {
    if (recording) return status();
    if (sending) throw new Error('Wait for profiling.stop() to finish before starting another capture.');
    if (!Number.isFinite(warmupSeconds) || warmupSeconds < 0 || warmupSeconds > 300) throw new Error('warmupSeconds must be between 0 and 300.');
    history ??= new Float64Array(PROFILE_LIMITS.retainedFrames * width);
    batch ??= new Float64Array(PROFILE_LIMITS.batchFrames * width);
    recording = true; started = clock(); endedAt = null; durationMs = 0; nextSequence = 0; retained = 0; cursor = 0; batchCount = 0;
    totalFrames = 0; droppedFrames = 0; events = []; eventHistory = []; session = 0; sessionStarted = started;
    // A failed previous recording remains available in getRecords() until a new start.
    // Starting a fresh capture deliberately resets its upload queue and counters.
    pending = []; uploadFailures = 0; uploadedRecords = 0; droppedRecords = 0; droppedEvents = 0; lastError = null;
    lastFlush = started; warmupMs = warmupSeconds * 1000;
    const suffix = globalThis.crypto?.randomUUID?.().slice(0, 8) || Math.random().toString(36).slice(2, 10);
    id = `${new Date().toISOString().replace(/[^0-9A-Za-z]/g, '-')}-${suffix}`;
    header = { schemaVersion: PROFILE_SCHEMA_VERSION, type: 'header', id, label: String(label).slice(0, 120), startedAt: new Date().toISOString(), warmupSeconds, environment: environment(renderer), settings: safeSnapshot(getSettings), diagnostics: safeSnapshot(getDiagnostics), note: NOTE, retention: { maxInMemoryFrames: PROFILE_LIMITS.retainedFrames, chunkIntervalMs: PROFILE_LIMITS.flushMs } };
    queue(header);
    if (renderer?.xr?.isPresenting) onSessionStart();
    void drain();
    return status();
  }

  function frame({ intervalMs = 0, cpuMs = 0, presenting = false, visible = true, sessionFrameRate = null } = {}) {
    if (!recording) return;
    // Never emit the first reset interval or invalid clock samples.
    if (!Number.isFinite(intervalMs) || intervalMs <= 0 || !Number.isFinite(cpuMs) || cpuMs < 0) return;
    const t = elapsed(), info = renderer?.info?.render, offset = cursor * width, batchOffset = batchCount * width;
    // Write numeric columns directly: no arrays, diagnostics, or JSON allocation per frame.
    history[offset] = t; history[offset + 1] = intervalMs; history[offset + 2] = cpuMs;
    history[offset + 3] = presenting ? 1 : 0; history[offset + 4] = visible ? 1 : 0;
    history[offset + 5] = positive(sessionFrameRate) ? sessionFrameRate : 0;
    history[offset + 6] = session; history[offset + 7] = presenting && clock() - sessionStarted < warmupMs ? 1 : 0;
    history[offset + 8] = info?.drawCalls || 0; history[offset + 9] = info?.triangles || 0;
    for (let column = 0; column < width; column++) batch[batchOffset + column] = history[offset + column];
    cursor = (cursor + 1) % PROFILE_LIMITS.retainedFrames;
    retained = Math.min(retained + 1, PROFILE_LIMITS.retainedFrames);
    totalFrames++; if (totalFrames > PROFILE_LIMITS.retainedFrames) droppedFrames++;
    batchCount++;
    if (batchCount === PROFILE_LIMITS.batchFrames || clock() - lastFlush >= PROFILE_LIMITS.flushMs) void flush('periodic');
  }

  function getRecords() {
    if (!header) return [];
    const from = retained === PROFILE_LIMITS.retainedFrames ? cursor : 0;
    const samples = Array.from({ length: retained }, (_, index) => rowAt(history, (from + index) % PROFILE_LIMITS.retainedFrames));
    return [header, { schemaVersion: PROFILE_SCHEMA_VERSION, type: 'chunk', id, reason: 'memory-export', samples, events: [...eventHistory], snapshot: { settings: safeSnapshot(getSettings), diagnostics: safeSnapshot(getDiagnostics) } }, { schemaVersion: PROFILE_SCHEMA_VERSION, type: 'end', id, endedAt, transport: { ...status(), inMemorySummaryOnly: true } }];
  }

  async function stop() {
    if (!recording) return header ? summarizeProfileRecords(getRecords()) : null;
    event('recordingend'); makeChunk('stop');
    recording = false; endedAt = new Date().toISOString(); durationMs = clock() - started;
    await drain();
    const summary = summarizeProfileRecords(getRecords());
    queue({ schemaVersion: PROFILE_SCHEMA_VERSION, type: 'end', id, endedAt, summary, transport: status() });
    await drain();
    return { ...summary, transport: { ...status(), inMemorySummaryOnly: true } };
  }

  renderer?.xr?.addEventListener?.('sessionstart', onSessionStart);
  renderer?.xr?.addEventListener?.('sessionend', () => { event('sessionend', { session }); void flush('sessionend'); });
  globalThis.addEventListener?.('pagehide', () => { if (recording) void flush('pagehide'); });
  globalThis.addEventListener?.('error', error => event('error', { message: String(error.message || ''), filename: error.filename, line: error.lineno, column: error.colno }));
  globalThis.addEventListener?.('unhandledrejection', error => event('unhandledrejection', { message: String(error.reason?.message || error.reason || '') }));
  renderer?.domElement?.addEventListener?.('webglcontextlost', () => { event('webglcontextlost'); void flush('webglcontextlost'); });
  if (enabled) start();
  return { start, stop, mark: label => event('marker', { label: String(label).slice(0, 200) }), status, event, frame, flush, getRecords };
}
