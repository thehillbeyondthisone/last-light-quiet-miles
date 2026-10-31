import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { summarizeProfileRecords } from '../../src/xr-lite/profiling.js';

export { summarizeProfileRecords };

const show = value => value == null ? 'unavailable' : String(value);
const safeText = value => String(value ?? '').replace(/[|\r\n]/g, ' ');
export function profileMarkdown(report) {
  const row = (label, stats) => `| ${label} | ${stats.frames} | ${show(stats.observedSeconds)} | ${show(stats.intervalMs.p50)} | ${show(stats.intervalMs.p95)} | ${show(stats.intervalMs.p99)} | ${show(stats.intervalMs.max)} | ${show(stats.jsCpuMs.p95)} | ${show(stats.longIntervalPercent)} |`;
  return [
    `# XR Lite profile: ${safeText(report.label)}`, '',
    `${report.startedAt} · ${report.id}`, '',
    report.note, '',
    `Warmup: ${report.warmupSeconds} seconds after each XR session entry. Hidden callbacks are excluded from visible timing groups.`, '',
    '| Phase | callbacks | observed s | interval p50 ms | p95 ms | p99 ms | max ms | JS CPU p95 ms | long intervals % |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
    row('XR steady', report.xrSteady), row('XR entry / warmup', report.xrWarmup), row('All visible XR', report.xrVisible), row('Desktop visible', report.desktopVisible), '',
    `Reported XR frame rates: ${report.xrVisible.reportedFrameRates.join(', ') || 'unavailable'}. No requested refresh rate is substituted for an unavailable measurement.`, '',
    report.missingCallbackDefinition, '',
    `GPU: ${safeText(report.environment?.gpu || 'unavailable')}`, '',
    `Browser: ${safeText(report.environment?.userAgent || 'unavailable')}`, '',
    `Settings: ${safeText(JSON.stringify(report.settings))}`, '',
    `Visible XR estimated missing callbacks: ${show(report.xrVisible.estimatedMissingCallbacks)}. Hidden frames: ${report.hiddenFrames}.`, '',
    `Analyzed frames: ${report.coverage.analyzedFrames}; recorder total: ${show(report.coverage.totalRecordedFrames)}; full frame coverage: ${report.coverage.complete ? 'yes' : 'no / unconfirmed'}. Analyzed time range: ${show(report.coverage.firstSampleMs)}–${show(report.coverage.lastSampleMs)} ms after recording start.`, '',
    report.coverage.note, '',
    '## Markers', '',
    ...(report.markers.length ? report.markers.map(marker => `- ${(marker.t / 1000).toFixed(1)} s: ${safeText(marker.detail?.label)}`) : ['None.']), '',
    '## Errors', '',
    ...(report.errors.length ? report.errors.map(error => `- ${(error.t / 1000).toFixed(1)} s: ${safeText(error.type)} ${safeText(error.detail?.message)}`) : ['None recorded.']), '',
    '## Recording integrity', '',
    report.transport ? `Upload failures: ${report.transport.uploadFailures ?? 'unavailable'}; dropped records: ${report.transport.droppedRecords ?? 'unavailable'}; dropped event samples: ${report.transport.droppedEvents ?? 'unavailable'}.` : 'No end record. The browser may still be recording, or the capture ended unexpectedly.', '',
    'Use Meta OVR Metrics / MQDH hardware captures alongside this report before drawing conclusions about sustained Quest performance.', '',
  ].join('\n');
}

export async function writeProfileReport(filename) {
  const lines = (await fs.readFile(filename, 'utf8')).split(/\r?\n/).filter(line => line.trim());
  const records = lines.map((line, index) => { try { return JSON.parse(line); } catch { throw new Error(`Invalid JSON at line ${index + 1} of ${filename}`); } });
  const report = summarizeProfileRecords(records);
  const base = filename.replace(/\.ndjson$/i, '');
  const jsonFile = `${base}-report.json`, markdownFile = `${base}-report.md`;
  const markdown = profileMarkdown(report);
  await fs.writeFile(jsonFile, JSON.stringify(report, null, 2) + '\n');
  await fs.writeFile(markdownFile, markdown);
  return { report, jsonFile, markdownFile, markdown };
}

async function main() {
  let filename = process.argv[2];
  if (!filename) {
    const directory = path.resolve('evidence/quest3-usb');
    const candidates = (await fs.readdir(directory).catch(() => [])).filter(name => name.endsWith('.ndjson')).sort();
    if (!candidates.length) throw new Error('No profiles found. Pass an XR Lite .ndjson capture path.');
    filename = path.join(directory, candidates.at(-1));
  }
  const result = await writeProfileReport(path.resolve(filename));
  console.log(result.markdown);
  console.log(`Saved ${result.jsonFile}\nSaved ${result.markdownFile}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
