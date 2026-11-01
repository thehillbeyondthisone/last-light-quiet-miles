import {WINDSHIELD, windshieldAirflow} from './windshieldModel.js';
import {wiperSweepPoint} from './wiperSweep.js';
import {rainIntensity} from './driveWeather.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const finite = (v, fallback = 0) => Number.isFinite(v) ? v : fallback;

// A bounded bead pool in glass-local metres. A spatial hash keeps coalescence
// local instead of testing every bead against every other bead. This model
// never reads the scene or raycasts; the wiper history controls water removal.
export function createWindshieldDrops({count = 360, random = Math.random} = {}) {
  const drops = Array.from({length: count}, () => ({
    x: (random() - .5) * (WINDSHIELD.width - .03),
    y: (random() - .5) * (WINDSHIELD.height - .02),
    r: .00065 + random() ** 2 * .0022,
    phase: random() * Math.PI * 2, visible: 0, delay: 0,
    vx: 0, vy: 0, pin:.0011+random()*.0012, source:0, age:1,
  }));
  const edgeCount=count>=64?Math.min(64,Math.floor(count*.18)):0,ordinaryCount=count-edgeCount;
  for(let i=ordinaryCount;i<count;i++){drops[i].r=0;drops[i].source=1;}
  const buckets = new Map(), cellSize = .014;
  let merges = 0, respawns = 0, clock = 0, lastExposure = 1, wiperBeads=0, collectedBeadVolume=0;
  const key = (x, y) => x + y * 256;
  function update(s, dt, history, onRun = null) {
    const delta = clamp(finite(dt), 0, .1), flow = windshieldAirflow(s);
    const exposure = rainIntensity(s) * (s.roadCovered ? .025 : 1);
    lastExposure = exposure; clock += delta;
    buckets.clear();
    for (let i = 0; i < drops.length; i++) {
      const b = drops[i], wet = history.wetnessAt(b.x, b.y), previousX = b.x, previousY = b.y;
      b.age+=delta;
      if(i>=ordinaryCount&&b.r<.0003){b.r=b.visible=0;continue;}
      // Swept beads shrink at the same local positions cleared by the blades.
      if (wet < .09&&!history.explicitWiping) b.r *= Math.exp(-delta * 20);
      else b.r = Math.max(0, b.r + delta * (exposure * Math.max(.12,wet) * .00011 - .000006));
      // Different contact-angle thresholds pin small beads. Coalescence or
      // further deposition releases them, producing intermittent runnels.
      const mobile = clamp((b.r - b.pin) / .0015);
      const targetX = flow.x * mobile + Math.sin(clock * 4 + b.phase) * mobile * .0015;
      const targetY = (flow.y - .006) * mobile - mobile * mobile * .032;
      const response = 1 - Math.exp(-delta * 6);
      b.vx += (targetX - b.vx) * response; b.vy += (targetY - b.vy) * response;
      b.x += b.vx * delta; b.y += b.vy * delta;
      // The physical motion path is captured before boundary recycling or
      // coalescence relocates a bead. Those discontinuities leave no trails.
      if (onRun && (wet >= .09||b.source===1) && mobile > .01 && b.visible > .03
        && Math.hypot(b.x - previousX, b.y - previousY) > .000001) {
        onRun(previousX, previousY, b.x, b.y, b.r, b.visible);
      }
      const outside = Math.abs(b.x) > .69 || Math.abs(b.y) > .289;
      if (outside || b.r < .0003) {
        b.visible = Math.max(0, b.visible - delta * 12);
        b.delay -= delta * exposure;
        if (i<ordinaryCount&&b.visible < .01 && b.delay <= 0 && exposure > .02) {
          b.x = (random() - .5) * 1.37; b.y = (random() - .5) * .57;
          b.r = .00045 + random() ** 2 * .0015;
          b.vx = b.vy = 0;b.age=0; b.delay = .25 + random() * 2; respawns++;
        }
        continue;
      }
      const target = b.source===1?1:wet > .09 ? clamp(wet * 1.7) : history.explicitWiping?clamp(exposure*.7):0;
      b.visible += (target - b.visible) * (1 - Math.exp(-delta * (target < b.visible ? 28 : 2.5)));
      if (b.visible < .03) continue;
      const cx = Math.floor((b.x + .7) / cellSize), cy = Math.floor((b.y + .3) / cellSize);
      let merged = false;
      for (let y = cy - 1; y <= cy + 1 && !merged; y++) {
        for (let x = cx - 1; x <= cx + 1 && !merged; x++) {
          for (const otherIndex of buckets.get(key(x, y)) ?? []) {
            const a = drops[otherIndex];
            if (a.visible < .03 || a.r < .0003 || Math.hypot(a.x - b.x, a.y - b.y) > (a.r + b.r) * .9) continue;
            const massA = a.r ** 3, massB = b.r ** 3, total = massA + massB;
            a.x = (a.x * massA + b.x * massB) / total;
            a.y = (a.y * massA + b.y * massB) / total;
            a.r = Math.cbrt(total);
            a.vx = (a.vx * massA + b.vx * massB) / total;
            a.vy = (a.vy * massA + b.vy * massB) / total;
            b.r = 0; b.visible = 0; b.delay = .3 + random() * 2;
            merges++; merged = true; break;
          }
        }
      }
      if (!merged) {
        const cell = key(cx, cy);
        if (!buckets.has(cell)) buckets.set(cell, []);
        buckets.get(cell).push(i);
      }
    }
  }
  function collectSweep(sweep){
    const volumeByRadius=new Float32Array(16);
    for(const b of drops){
      if(b.r<.0003||b.visible<.03)continue;
      const hit=wiperSweepPoint(b.x,b.y,sweep,b.r*.4);if(!hit)continue;
      const volume=4*Math.PI/3*b.r**3*.96;
      volumeByRadius[hit.bin]+=volume;collectedBeadVolume+=volume;
      b.r*=Math.cbrt(.04);b.visible*=.2;
    }
    return volumeByRadius;
  }
  function addWaterBead(x,y,radius,vx=0,vy=0){
    if(![x,y,radius,vx,vy].every(Number.isFinite)||radius<=0||Math.abs(x)>.695||Math.abs(y)>.294)return false;
    let target=null;
    for(let i=ordinaryCount;i<count;i++)if(drops[i].r<.0003||drops[i].visible<.02){target=drops[i];break;}
    if(!target){
      let distance=.025;
      for(const b of drops){const d=Math.hypot(b.x-x,b.y-y);if(d<distance){target=b;distance=d;}}
      if(!target)return false;
      const a=target.r**3,b=radius**3,total=a+b;
      target.x=(target.x*a+x*b)/total;target.y=(target.y*a+y*b)/total;target.r=Math.cbrt(total);
      target.vx=(target.vx*a+vx*b)/total;target.vy=(target.vy*a+vy*b)/total;target.source=1;target.visible=1;
    }else Object.assign(target,{x,y,r:radius,vx,vy,visible:1,source:1,age:0,pin:.0012});
    wiperBeads++;return true;
  }
  return {drops, update, collectSweep, addWaterBead, diagnostics: () => ({
    beadCount: count, merges, respawns, rainExposure: lastExposure,
    wiperBeads,collectedBeadVolume,edgePool:edgeCount,
    mobileBeads: drops.filter(b => b.r > .00115 && b.visible > .03).length,
    visibleBeads: drops.filter(b => b.visible > .03 && b.r > .0003).length,
    coalescence: 'volume conserving spatial hash',
  })};
}
