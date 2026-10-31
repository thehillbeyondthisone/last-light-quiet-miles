import {WINDSHIELD} from './windshieldModel.js';
import {wiperSweepPoint} from './wiperSweep.js';

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;

// A local height history for running water, independent of scene render targets.
// RG holds signed normal-like gradients about 128, B height, A soft coverage.
// Stamp motion before update() so deposition, wiper removal and texture packing
// all belong to the same frame. There is no trail across respawn or merge jumps.
export function createWindshieldTrailField({width = 384, height = 160} = {}) {
  width = Math.round(clamp(finite(width, 384), 16, 768));
  height = Math.round(clamp(finite(height, 160), 8, 384));
  const count = width * height, heights = new Float32Array(count), smears = new Float32Array(count), pixels = new Uint8Array(count * 4);
  const meterX = Float32Array.from({length: width}, (_, x) => ((x + .5) / width - .5) * WINDSHIELD.width);
  const meterY = Float32Array.from({length: height}, (_, y) => ((y + .5) / height - .5) * WINDSHIELD.height);
  const stepX = WINDSHIELD.width / width, stepY = WINDSHIELD.height / height;
  const halfPixel = Math.hypot(stepX, stepY) * .38;
  for (let i = 0; i < count; i++) {pixels[i * 4] = 128; pixels[i * 4 + 1] = 128;}
  let version = 0, depositedSegments = 0, rejectedSegments = 0, wipedCells = 0, activeCells = 0, smearCells=0, pending = false;

  function deposit(x0, y0, x1, y1, radius, strength = 1, smear=false) {
    if (![x0, y0, x1, y1, radius, strength].every(Number.isFinite) || radius <= 0 || strength <= 0) {
      rejectedSegments++; return false;
    }
    const dx = x1 - x0, dy = y1 - y0, lengthSquared = dx * dx + dy * dy;
    // At the maximum supported airflow a bead advances well under one cm per
    // update. Reject discontinuities instead of drawing pane-wide teleport lines.
    if (lengthSquared > .05 ** 2 || lengthSquared < 1e-12) {rejectedSegments++; return false;}
    const support = clamp(radius * .58, .00055, .0042) + halfPixel;
    const minX = Math.max(0, Math.floor((Math.min(x0, x1) - support) / WINDSHIELD.width * width + width / 2));
    const maxX = Math.min(width - 1, Math.floor((Math.max(x0, x1) + support) / WINDSHIELD.width * width + width / 2));
    const minY = Math.max(0, Math.floor((Math.min(y0, y1) - support) / WINDSHIELD.height * height + height / 2));
    const maxY = Math.min(height - 1, Math.floor((Math.max(y0, y1) + support) / WINDSHIELD.height * height + height / 2));
    if (minX > maxX || minY > maxY) {rejectedSegments++; return false;}
    const amount = clamp(strength) * .85;
    let changed = false;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const t = clamp(((meterX[x] - x0) * dx + (meterY[y] - y0) * dy) / lengthSquared);
        const distance = Math.hypot(meterX[x] - x0 - dx * t, meterY[y] - y0 - dy * t);
        const envelope = 1 - clamp(distance / support);
        const water = amount * envelope * envelope;
        const index = y * width + x;
        const field=smear?smears:heights;
        if (water > field[index]) {field[index] = water; changed = true;}
      }
    }
    if (changed) {depositedSegments++; pending = true;}
    return changed;
  }
  const depositSegment=(x0,y0,x1,y1,radius,strength=1)=>deposit(x0,y0,x1,y1,radius,strength,false);
  const depositSmear=(x0,y0,x1,y1,radius,strength=1)=>deposit(x0,y0,x1,y1,radius,strength,true);

  function clearSweep(sweep){
    let removed=0;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const i=y*width+x;if(heights[i]===0&&smears[i]===0)continue;
      if(wiperSweepPoint(meterX[x],meterY[y],sweep)){
        removed+=heights[i];heights[i]=0;smears[i]*=.08;wipedCells++;pending=true;
      }
    }
    return removed;
  }

  function update(dt, history) {
    if (!pending && activeCells === 0 && smearCells===0) return false;
    const delta = clamp(finite(dt, 0), 0, .1), decay = Math.exp(-delta * .24);
    activeCells = 0;smearCells=0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = y * width + x, previous = heights[index];
        if (previous === 0 && smears[index]===0) continue;
        let water = previous * decay;
        smears[index]*=Math.exp(-delta*.72);
        if(smears[index]<.001)smears[index]=0;
        if (history?.wetnessAt && history.wetnessAt(meterX[x], meterY[y]) < .09) {water = 0;smears[index]=0; wipedCells++;}
        if (water < .001) water = 0;
        heights[index] = water;
        if (water > 0) activeCells++;
        if(smears[index]>0)smearCells++;
      }
    }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = y * width + x, water = heights[index], k = index * 4;
        // Central differences preserve a visible edge even in the thin film
        // after its bead has moved on. Gradients stay bounded at merged paths.
        const left = x > 0 ? heights[index - 1] : water, right = x + 1 < width ? heights[index + 1] : water;
        const down = y > 0 ? heights[index - width] : water, up = y + 1 < height ? heights[index + width] : water;
        pixels[k] = Math.round(128 + clamp((left - right) * 1.25, -1, 1) * 127);
        pixels[k + 1] = Math.round(128 + clamp((down - up) * 1.25, -1, 1) * 127);
        pixels[k + 2] = Math.round(clamp(smears[index]*3)*255);
        // Soft coverage follows the residual height rather than staying an
        // opaque painted line while the water evaporates.
        pixels[k + 3] = Math.round(clamp(Math.max(water*3.5,smears[index]*1.8))*255);
      }
    }
    pending = false; version++; return true;
  }

  function sample(x, y) {
    const ix = Math.floor(clamp(finite(x, 0) / WINDSHIELD.width + .5, 0, 1 - Number.EPSILON) * width);
    const iy = Math.floor(clamp(finite(y, 0) / WINDSHIELD.height + .5, 0, 1 - Number.EPSILON) * height);
    return heights[iy * width + ix];
  }
  return {width, height, heights, smears, pixels, depositSegment, depositSmear, clearSweep, update, sample,
    diagnostics: () => ({resolution: [width, height], version, activeCells, smearCells, depositedSegments, rejectedSegments,
      wipedCells, textureBytes: pixels.byteLength, historyBytes: heights.byteLength+smears.byteLength, decayHalfLifeSeconds: Math.log(2) / .24, renderPasses: 0})};
}
