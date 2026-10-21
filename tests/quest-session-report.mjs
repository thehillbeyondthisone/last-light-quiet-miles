// Summarises a headset session recorded with ?log=1 (src/z31/sessionLog.js, saved by serve.mjs).
//   node tests/quest-session-report.mjs [evidence/quest3-sessions/<id>.ndjson] [--entry=30]
// (default: newest log; --entry is the minimum seconds after Enter VR counted as entry, not steady)
// Writes <id>-report.json and <id>-report.md next to the log and prints the Markdown.
// Browser-side numbers only: XR frame cadence and loop CPU as Chrome saw them, not GPU time or
// what Steam Link finally showed in the headset (see QUEST3_SESSION.md for the cross-checks).
import fs from 'node:fs/promises';
import path from 'node:path';
const dir='evidence/quest3-sessions';
const args=process.argv.slice(2),entrySeconds=Number(args.find(a=>a.startsWith('--entry='))?.slice(8)??30);
let file=args.find(a=>!a.startsWith('--'));
if(!file){const logs=(await fs.readdir(dir).catch(()=>[])).filter(f=>f.endsWith('.ndjson')).sort();if(!logs.length){console.error(`No session logs in ${dir}.`);process.exit(1);}file=path.join(dir,logs.at(-1));}
const lines=(await fs.readFile(file,'utf8')).split('\n').filter(Boolean).map(l=>JSON.parse(l));
const header=lines.find(l=>l.type==='header');if(!header)throw new Error('No header line: not a session log.');
const chunks=lines.filter(l=>l.type==='chunk'),F={},events=chunks.flatMap(c=>c.events),flags=header.flags;
for(const c of header.columns)F[c]=chunks.flatMap(ch=>ch.frames[c]);
const n=F.t.length,snapshot=chunks.at(-1)?.snapshot||{};
if(!n){console.error('The log has no presenting frames.');process.exit(1);}
const has=(i,flag)=>(F.flags[i]&flags[flag])!==0;
// Frame budget: the session's reported rate, else the nearest standard rate to the median cadence.
const pct=(values,p)=>{if(!values.length)return null;const s=Float64Array.from(values).sort();return s[Math.min(s.length-1,Math.floor(s.length*p))];};
const starts=events.filter(e=>e.type==='sessionStart'),reported=starts.map(e=>e.frameRate).find(Number.isFinite);
const medianInterval=pct(F.interval.filter(v=>v>0),.5),rate=reported||[72,80,90,120].reduce((a,b)=>Math.abs(1000/b-medianInterval)<Math.abs(1000/a-medianInterval)?b:a),budget=1000/rate;
// Entry: the first --entry seconds of each session, or until stereo shaders finish linking, whichever is longer.
const entryEnd=starts.map(s=>{let t=s.t+entrySeconds*1000;for(let i=0;i<n;i++)if(F.t[i]>=s.t&&F.t[i]<s.t+120000&&has(i,'compiling'))t=Math.max(t,F.t[i]);return{from:s.t,to:t};});
const inEntry=i=>entryEnd.some(w=>F.t[i]>=w.from&&F.t[i]<=w.to);
const r1=v=>v==null?null:+v.toFixed(1),max=a=>a.length?a.reduce((m,v)=>v>m?v:m,-Infinity):null;// no spread: logs exceed argument limits
function stats(filter){
  const iv=[],cpu=[];let seconds=0,missed=0;
  for(let i=0;i<n;i++){if(F.interval[i]<=0||has(i,'hidden')||!filter(i))continue;iv.push(F.interval[i]);cpu.push(F.cpu[i]);seconds+=F.interval[i]/1000;if(F.interval[i]>budget*1.5)missed++;}
  return{frames:iv.length,seconds:r1(seconds),p50:r1(pct(iv,.5)),p95:r1(pct(iv,.95)),p99:r1(pct(iv,.99)),max:r1(max(iv)),missedPct:iv.length?+(missed/iv.length*100).toFixed(2):null,cpuP50:r1(pct(cpu,.5)),cpuP95:r1(pct(cpu,.95))};
}
const steady=i=>!inEntry(i);
const conditions={
  'All steady frames':steady,
  'Parked / stopped':i=>steady(i)&&!has(i,'moving'),
  'Moving':i=>steady(i)&&has(i,'moving'),
  'Moving, a car within 25 m':i=>steady(i)&&has(i,'moving')&&F.nearCar[i]<25,
  'Hands on wheel':i=>steady(i)&&F.hands[i]>0,
  'Bodysonic on':i=>steady(i)&&has(i,'bodysonic'),
  'T-top off (rain in cabin)':i=>steady(i)&&has(i,'ttopOff'),
  'Reduced effects':i=>steady(i)&&has(i,'low'),
  'Balanced effects':i=>steady(i)&&!has(i,'low'),
};
const timing=Object.fromEntries(Object.entries(conditions).map(([k,f])=>[k,stats(f)]));
const entry=entryEnd.map(w=>({session:starts.find(s=>s.t===w.from)?.session,seconds:r1((w.to-w.from)/1000),...stats(i=>F.t[i]>=w.from&&F.t[i]<=w.to)}));
// Hitches: steady frames over twice the budget, with what was happening just before.
const around=(t,before,after)=>events.filter(e=>e.t>=t-before&&e.t<=t+after&&e.type!=='inputs').map(e=>`${e.type}${e.id?':'+e.id:e.hand?':'+e.hand:''}`);
const frameAt=t=>{let lo=0,hi=n-1;while(lo<hi){const m=(lo+hi)>>1;if(F.t[m]<t)lo=m+1;else hi=m;}return lo;};
const worstNear=(t,ms)=>{let w=0;for(let i=frameAt(t-ms);i<n&&F.t[i]<=t+ms;i++)w=Math.max(w,F.interval[i]);return r1(w);};
const hitches=[];for(let i=0;i<n;i++)if(steady(i)&&!has(i,'hidden')&&F.interval[i]>budget*2)hitches.push(i);
const topHitches=hitches.sort((a,b)=>F.interval[b]-F.interval[a]).slice(0,15).sort((a,b)=>a-b).map(i=>({atS:r1(F.t[i]/1000),ms:r1(F.interval[i]),cpu:r1(F.cpu[i]),speed:r1(F.speed[i]),hands:F.hands[i],nearCarM:F.nearCar[i]<999?r1(F.nearCar[i]):null,events:around(F.t[i],1000,0)}));
// Steering by hand.
const grabs=events.filter(e=>e.type==='grab'),misses=events.filter(e=>e.type==='grabMiss');
let oneHand=0,twoHands=0,maxSteer=0;for(let i=0;i<n;i++){const s=F.interval[i]/1000;if(F.hands[i]===1)oneHand+=s;else if(F.hands[i]>=2)twoHands+=s;if(F.hands[i]>0)maxSteer=Math.max(maxSteer,Math.abs(F.steer[i]));}
const steering={grabs:grabs.length,misses:misses.length,missRate:grabs.length+misses.length?+(misses.length/(grabs.length+misses.length)).toFixed(2):null,
  grabFromRimM:{p50:pct(grabs.map(g=>g.fromRim),.5),max:max(grabs.map(g=>g.fromRim))},missFromRimM:misses.map(m=>m.fromRim).sort((a,b)=>a-b),
  secondsOneHand:r1(oneHand),secondsTwoHands:r1(twoHands),maxSteerWhileHeld:+maxSteer.toFixed(2),releases:events.filter(e=>e.type==='release').length,bumps:events.filter(e=>e.type==='bump').length};
// Haptics: did the runtime expose and accept pulses?
const inputs=events.filter(e=>e.type==='inputs'||e.type==='sessionStart').map(e=>e.inputs).filter(a=>a?.length).at(-1)||[];
let hapticFrames=0,bodysonicSeconds=0;const bass=[];for(let i=0;i<n;i++){if(F.haptic[i]>0)hapticFrames++;if(has(i,'bodysonic')){bodysonicSeconds+=F.interval[i]/1000;bass.push(F.bass[i]);}}
const haptics={controllers:inputs.map(c=>({hand:c.handedness,profile:c.profiles?.[0]||null,hapticActuators:c.hapticActuators,vibrationActuator:c.vibrationActuator})),counters:snapshot.xr?.haptics||null,framesWithPulse:hapticFrames,bodysonicSeconds:r1(bodysonicSeconds),bodysonicBassEnergyP50:bass.length?+pct(bass,.5).toFixed(3):null,bodysonicBassEnergyP95:bass.length?+pct(bass,.95).toFixed(3):null};
// Audio: what played, and what the head unit was asked to do.
let audioSeconds=0;for(let i=0;i<n;i++)if(has(i,'audio'))audioSeconds+=F.interval[i]/1000;
const controls={};for(const e of events)if(e.type==='control')controls[e.id]=(controls[e.id]||0)+1;
const audio={secondsWithAudio:r1(audioSeconds),final:snapshot.audio||null};
// Seated fit: head position relative to the seated eye point (x right, y up, -z forward).
const seat=header.seat,dx=F.headX.map(v=>v-seat[0]),dy=F.headY.map(v=>v-seat[1]),fwd=F.headZ.map(v=>seat[2]-v),cm=v=>v==null?null:Math.round(v*100);
const head={note:'cm from the seated eye point; recenter resets it to 0',rightCm:{p5:cm(pct(dx,.05)),p50:cm(pct(dx,.5)),p95:cm(pct(dx,.95))},upCm:{p5:cm(pct(dy,.05)),p50:cm(pct(dy,.5)),p95:cm(pct(dy,.95))},forwardCm:{p5:cm(pct(fwd,.05)),p50:cm(pct(fwd,.5)),p95:cm(pct(fwd,.95)),max:cm(max(fwd))},recenters:events.filter(e=>e.type==='recenter').length};
const markers=events.filter(e=>e.type==='marker').map(e=>{const i=frameAt(e.t);return{atS:r1(e.t/1000),hand:e.hand,speed:r1(F.speed[i]),hands:F.hands[i],nearCarM:F.nearCar[i]<999?r1(F.nearCar[i]):null,worstFrameMsWithin1s:worstNear(e.t,1000),events:around(e.t,3000,0).filter(x=>!x.startsWith('marker'))};});
const session={id:header.id,startedAt:header.startedAt,renderer:header.glRenderer,revision:header.revision,userAgent:header.userAgent,sessions:starts.length,
  settingsAtEntry:starts.map(s=>s.settings||null),presentingSeconds:r1(F.interval.reduce((a,b)=>a+b,0)/1000),frameRateReported:reported||null,frameRateUsed:rate,budgetMs:r1(budget),supportedFrameRates:starts[0]?.supportedFrameRates||null,framebuffer:starts[0]?.framebuffer||null,
  visibilityChanges:events.filter(e=>e.type==='visibility').map(e=>({atS:r1(e.t/1000),state:e.state})),asyncCompile:snapshot.asyncCompile||null,chunks:chunks.length};
const report={source:file,generatedAt:new Date().toISOString(),session,timing,entry,hitches:{count:hitches.length,thresholdMs:r1(budget*2),worst:topHitches},steering,haptics,audio,controls,head,markers};
// Markdown.
const row=(k,s)=>`| ${k} | ${s.seconds??0} | ${s.p50??'–'} | ${s.p95??'–'} | ${s.p99??'–'} | ${s.max??'–'} | ${s.missedPct??'–'} | ${s.cpuP95??'–'} |`;
const md=[`# Quest 3 session ${session.id}`,'',`${session.startedAt} · ${session.renderer} · three r${session.revision} · ${session.presentingSeconds} s presenting over ${session.sessions} VR session(s)`,'',
  `Frame budget **${session.budgetMs} ms** (${rate} Hz, ${reported?'reported by the session':'estimated from the median interval'}). Supported rates: ${session.supportedFrameRates?.join(', ')||'not exposed'}. Framebuffer: ${session.framebuffer?.join('×')||'n/a'}. "Missed" = interval over 1.5× budget.`,'',
  ...session.settingsAtEntry.map((s,i)=>s?`At entry ${i+1}: ignition ${s.ignition?'on':'off'}, ${s.source} ${s.tape?'playing':'paused'}${s.muted?' (muted)':''}, volume ${s.volume}, Bodysonic ${s.bodysonic?`on ${Math.round(s.bodyLevel*100)}%`:'off'}, rain ${s.rain?'on':'off'}, T-tops ${s.ttopL&&s.ttopR?'fitted':'off'}, ${s.low?'Reduced':'Balanced'} effects.`:''),'',
  '## Frame timing (after entry)','','| Condition | s | p50 ms | p95 ms | p99 ms | max ms | missed % | CPU p95 ms |','|---|---:|---:|---:|---:|---:|---:|---:|',...Object.entries(timing).filter(([,s])=>s.frames).map(([k,s])=>row(k,s)),'',
  '## Entry (shader linking)','','| Session | s | p95 ms | max ms | missed % |','|---|---:|---:|---:|---:|',...entry.map(e=>`| ${e.session} | ${e.seconds} | ${e.p95??'–'} | ${e.max??'–'} | ${e.missedPct??'–'} |`),'',
  `## Hitches over ${r1(budget*2)} ms: ${hitches.length}`,'',...(topHitches.length?['| at s | ms | CPU ms | km/h | hands | car m | events in the second before |','|---:|---:|---:|---:|---:|---:|---|',...topHitches.map(h=>`| ${h.atS} | ${h.ms} | ${h.cpu} | ${h.speed} | ${h.hands} | ${h.nearCarM??'–'} | ${h.events.join(', ')||'–'} |`)]:['None.']),'',
  '## Steering by hand','',`Grabs ${steering.grabs}, misses ${steering.misses}${steering.missRate!=null?` (miss rate ${steering.missRate})`:''}; hand distance from the rim at grab p50 ${steering.grabFromRimM.p50?.toFixed(3)??'–'} m, max ${steering.grabFromRimM.max?.toFixed(3)??'–'} m (reach limit 0.11 m). Misses at ${steering.missFromRimM.map(v=>v.toFixed(2)).join(', ')||'–'} m.`,
  `Held one-handed ${steering.secondsOneHand} s, two-handed ${steering.secondsTwoHands} s; max steer while held ${steering.maxSteerWhileHeld}. Bumps ${steering.bumps}.`,'',
  '## Haptics','',...haptics.controllers.map(c=>`- ${c.hand}: ${c.profile||'unknown profile'} · hapticActuators ${c.hapticActuators}${c.vibrationActuator?' · vibrationActuator present':''}`),
  `- Pulses: ${haptics.counters?`sent ${haptics.counters.sent}, no actuator ${haptics.counters.noActuator}, rejected ${haptics.counters.rejected}, resolved false ${haptics.counters.resolvedFalse}`:'no counters recorded'}; Bodysonic on ${haptics.bodysonicSeconds} s (bass energy p50 ${haptics.bodysonicBassEnergyP50??'–'}, p95 ${haptics.bodysonicBassEnergyP95??'–'}; pulses fire above 0.04).`,'',
  '## Audio','',`Audio playing ${audio.secondsWithAudio} s. Final: context ${audio.final?.context??'–'}, source ${audio.final?.source??'–'}, title ${audio.final?.title??'–'}${audio.final?.error?`, error ${audio.final.error}`:''}.`,`Controls used: ${Object.entries(controls).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${k}×${v}`).join(', ')||'none'}.`,'',
  '## Seated fit (head vs seated eye point)','',`Right ${head.rightCm.p5}/${head.rightCm.p50}/${head.rightCm.p95} cm, up ${head.upCm.p5}/${head.upCm.p50}/${head.upCm.p95} cm, forward ${head.forwardCm.p5}/${head.forwardCm.p50}/${head.forwardCm.p95} cm (p5/p50/p95; max forward lean ${head.forwardCm.max} cm). Recenters: ${head.recenters}.`,'',
  `## Markers: ${markers.length}`,'',...(markers.length?['| at s | hand | km/h | hands | car m | worst frame ±1 s | events in the 3 s before |','|---:|---|---:|---:|---:|---:|---|',...markers.map(m=>`| ${m.atS} | ${m.hand} | ${m.speed} | ${m.hands} | ${m.nearCarM??'–'} | ${m.worstFrameMsWithin1s} | ${m.events.join(', ')||'–'} |`)]:['None.']),''].join('\n');
const base=file.replace(/\.ndjson$/,'');
await fs.writeFile(`${base}-report.json`,JSON.stringify(report,null,1));await fs.writeFile(`${base}-report.md`,md);
console.log(md);
