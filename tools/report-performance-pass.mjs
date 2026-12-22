import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const read=async path=>JSON.parse(await fs.readFile(path,'utf8'));
const sha=async path=>createHash('sha256').update(await fs.readFile(path)).digest('hex');
const source=await read('evidence/performance-source-before.json');
const preserved={};
for(const path of Object.keys(source.files).filter(path=>!path.startsWith('.runtime/'))){
  preserved[path]=await sha(path)===source.files[path].sha256;
  assert.equal(preserved[path],true,'Full detail/source preserved: '+path);
}
for(const path of ['east-port/city-kit.glb','east-port/kit-metadata.json','journey/journey-scenery.glb','journey/scenery-metadata.json']){
  preserved['public/'+path]=await sha('public/'+path)===await sha('.runtime/performance-pass-before/'+path);
  assert.equal(preserved['public/'+path],true,'Original scenery/collision source preserved: '+path);
}
const profiles=[];
for(const [label,suffix] of [['1280 × 720',''],['2560 × 1440','-1440p']]){
  const before=await read(`evidence/performance-before${suffix}.json`),after=await read(`evidence/performance-after${suffix}.json`);
  for(const report of [before,after]){
    assert.equal(report.runs.length,3);
    for(const run of report.runs){assert.equal(run.failure,undefined);assert.deepEqual(run.errors,[]);assert.deepEqual(run.failedRequests,[]);}
  }
  for(const run of after.runs){
    assert.deepEqual(run.consoleErrors,[]);
    assert.equal(run.initialDiagnostics.compile.pending,0);
    assert.equal(run.initialDiagnostics.compile.linked,0,'Visible startup shaders reuse prepared programs');
    for(const view of Object.values(run.views))assert.equal(view.pendingMax,0,'No missing/pending programs during FPS measurement');
  }
  profiles.push({label,method:after.method,before:before.summary,after:after.summary,
    startupReduction:1-after.summary.navigationReadyMs/before.summary.navigationReadyMs,
    hardware:after.runs[0].initialDiagnostics.hardware,
    shaderPreparations:after.runs.map(run=>run.initialDiagnostics.startupPreparation),
    steadyCompilation:after.runs.map(run=>Object.fromEntries(Object.entries(run.views).map(([name,view])=>[name,view.pendingMax])))});
}
const garage=await read('evidence/car-lod-browser.json');assert.equal(garage.failure,undefined);
const desktop=await read('evidence/game-ready-after-browser.json'),stereo=await read('evidence/game-ready-xr.json');
for(const record of [desktop,stereo]){assert.equal(record.failure,undefined);assert.deepEqual(record.errors,[]);assert.deepEqual(record.requests,[]);}
const carCases=Object.fromEntries(garage.cases.map(row=>[row.name,{distance:row.distance,triangles:row.measurement.renderTriangles.mean,
  calls:row.measurement.calls.mean,fps:row.measurement.fps,frameMs:row.measurement.frameMs}]));
const scenery=await read('evidence/scenery-lod-authoring.json');
const summary={date:'2026-11-11',timezone:'America/Chicago',profiles,carCases,preserved,
  functionalChecks:{desktop:desktop.checks,garage:garage.checks,emulatedStereo:stereo.checks},
  scenery:scenery.assets.map(({scene,sourceBytes,outputBytes,triangles})=>({scene,sourceBytes,outputBytes,triangles})),
  limits:['Both measured resolutions are approximately 60 Hz presentation limited on this desktop; do not infer an FPS increase from reduced triangle counts.',
    'New Chromium processes with HTTP/GPU shader disk caches disabled; OS/driver caches were not purged.',
    'Desktop ANGLE/WebGL2 through the upstream WebGPURenderer. These are not native Quest performance measurements.']};
const f=(n,d=1)=>n.toFixed(d),i=n=>Math.round(n).toLocaleString('en-US');
const lines=['# Z31 performance pass','',`Measured 2026-11-11 in America/Chicago on ${profiles[0].hardware}.`,'',
  'Three fresh headless Chromium processes per build and resolution, using the real desktop GPU. Same prescribed city/expressway paths, seated camera, rain, wipers, post effects and quality settings. The stock head unit has its tape paused, so these FPS samples do not stress music-triggered vision. No slow-frame removal. Navigation time ends when Drive is enabled and the initial scene has completed shader linking. HTTP and GPU shader disk caches are disabled; OS/driver caches are not purged.','',
  '| Resolution / metric | Before | After |','|---|---:|---:|'];
for(const p of profiles){
  lines.push(`| ${p.label} fresh-browser load | ${f(p.before.navigationReadyMs/1000)} s | ${f(p.after.navigationReadyMs/1000)} s (${f(p.startupReduction*100,0)}% shorter) |`);
  for(const name of ['city','expressway']){
    const b=p.before.views[name],a=p.after.views[name];
    lines.push(`| ${p.label} ${name} FPS | ${f(b.fps)} | ${f(a.fps)} |`,
      `| ${p.label} ${name} p95 frame time | ${f(b.p95Ms)} ms | ${f(a.p95Ms)} ms |`,
      `| ${p.label} ${name} mean submitted triangles/frame | ${i(b.meanTriangles)} | ${i(a.meanTriangles)} |`,
      `| ${p.label} ${name} mean draw calls/frame | ${f(b.meanCalls)} | ${f(a.meanCalls)} |`);
  }
}
lines.push('','Both resolutions were approximately 60 FPS presentation limited before and after. The measured gains are startup time, geometry workload, draw calls and asset size; this desktop test does not demonstrate a higher capped frame rate.','',
  '## Cockpit and distance detail','',
  'The full player-car GLB and both Blender source files have identical SHA-256 hashes to the pre-pass versions. The seated car retains its full geometry, textures, instruments and controls.','',
  '| Garage distance | Geometry before → after | Draw calls before → after | FPS before → after |','|---|---:|---:|---:|');
for(const [name,label] of [['near','7 m'],['middle','20 m'],['far','40 m']]){
  const b=carCases[name+'-off'],a=carCases[name+'-on'];
  lines.push(`| ${label} | ${i(b.triangles)} → ${i(a.triangles)} | ${i(b.calls)} → ${i(a.calls)} | ${f(b.fps)} → ${f(a.fps)} |`);
}
lines.push('','Car distance levels load only beyond their thresholds, retain the full source until ready, and immediately restore full detail near the car or during body inspection. Distant cabin fittings are simplified.','',
  'Journey and East Port use Blender-authored high/middle/far meshes, bounds-aware distance selection, hysteresis and per-camera BatchedMesh culling. Road/collision metadata is unchanged.','',
  '| Scenery | Original bytes | Packed bytes including all LODs | High / middle / far triangles |','|---|---:|---:|---:|');
for(const a of summary.scenery)lines.push(`| ${a.scene} | ${i(a.sourceBytes)} | ${i(a.outputBytes)} | ${a.triangles.map(i).join(' / ')} |`);
lines.push('','## Startup implementation','',
  'Core, mirror, collision-height, beauty MRT, rain, water and optional vision materials submit program links in a shared scoped queue. CPU node building still yields between objects. Both transparent-side variants and the actual RTT/bloom filter attachments are prepared before the first live frames. All queued work completes before Drive is enabled; no effect was removed or lowered to produce these timings. Renderer hooks, material sides, attachments and scene state restore on success and failure.','',
  '## Reproduce and evidence','',
  '- `npm run test:performance`','- `node tests/performance-pass-browser.mjs --phase=after --runs=3`','- `node tests/performance-pass-browser.mjs --phase=after-1440p --runs=3 --viewport=2560x1440`','- `npm run test:car:lod`','',
  'Raw timings and every sampled interval are in `performance-before.json`, `performance-after.json` and their `-1440p` counterparts. Garage measurements and matching screenshots are recorded by `car-lod-browser.json`. The local pre-pass production build is retained under `.runtime/performance-pass-before` for comparison.','',
  `Final acceptance passed ${desktop.checks.length} desktop gameplay checks, ${garage.checks.length} garage LOD checks and ${stereo.checks.length} emulated-stereo checks, with no page errors or failed HTTP requests. Production build, 236 core unit tests, 21 performance tests, seven master-cabin tests and 12 local server tests passed.`,
  '', 'Native headset frame rate, thermals and comfort require a physical Quest session. Emulated stereo is functional validation only.','');
const img=file=>process.cwd().replaceAll('\\','/')+'/evidence/'+file;
lines.push('## Matched visual checks','',
  'Captures follow the same prescribed moving path and seated camera. Clock and rain animation advance independently; the cockpit mesh source is identical.','',
  '| Before | After |','|---|---|',
  `| ![Before driver view](${img('performance-before-city.png')}) | ![After driver view](${img('performance-after-city.png')}) |`,'',
  'The garage pair uses the same 20 m camera pose. The reduced model retains the exterior silhouette while simplifying distant cabin fittings.','',
  '| Full detail | Middle distance LOD |','|---|---|',
  `| ![Full car at 20m](${img('car-lod-middle-off.png')}) | ![Reduced car at 20m](${img('car-lod-middle-on.png')}) |`,'');
await fs.writeFile('evidence/performance-pass-summary.json',JSON.stringify(summary,null,2));
await fs.writeFile('evidence/performance-pass-report.md',lines.join('\n'));
console.log(JSON.stringify(profiles.map(p=>({resolution:p.label,beforeMs:p.before.navigationReadyMs,afterMs:p.after.navigationReadyMs,reduction:p.startupReduction}))));
