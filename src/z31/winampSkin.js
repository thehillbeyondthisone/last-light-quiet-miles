// Classic Winamp 2.x skins (.wsz = zip of BMPs + txt) replace the complete head unit.
// Keep the title bar and transport row as well as the live main-window readouts.
// Coordinates follow Winamp's own main-window layout. Modern .wal skins are not supported.

export const WINAMP_VIEW = { width: 275, height: 116 };

// ---- zip ---------------------------------------------------------------------------------------
async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function unzip(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('Not a zip file');
  const count = view.getUint16(end + 10, true);
  let p = view.getUint32(end + 16, true);
  const files = new Map(), decoder = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true), size = view.getUint32(p + 20, true);
    const nameLength = view.getUint16(p + 28, true), extra = view.getUint16(p + 30, true), comment = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true), name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength));
    p += 46 + nameLength + extra + comment;
    if (name.endsWith('/')) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    // Skins are matched case-insensitively and may sit inside a folder.
    const key = name.split(/[\\/]/).pop().toLowerCase();
    if (!files.has(key) && (method === 0 || method === 8)) files.set(key, method === 8 ? () => inflate(data) : async () => data);
  }
  return files;
}

// ---- images --------------------------------------------------------------------------------
// Browsers decode most BMPs; this fallback covers uncompressed 1/4/8/24/32-bit files.
function decodeBmp(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint16(0, true) !== 0x4d42) throw new Error('Not a BMP');
  const offset = v.getUint32(10, true), header = v.getUint32(14, true), w = v.getInt32(18, true), rawH = v.getInt32(22, true);
  const bpp = v.getUint16(28, true), compression = v.getUint32(30, true), h = Math.abs(rawH);
  if (compression !== 0 && compression !== 3) throw new Error('Compressed BMP');
  const colors = v.getUint32(46, true) || (bpp <= 8 ? 1 << bpp : 0), palette = [];
  for (let i = 0; i < colors; i++) { const o = 14 + header + i * 4; palette.push([v.getUint8(o + 2), v.getUint8(o + 1), v.getUint8(o)]); }
  const stride = Math.ceil(w * bpp / 32) * 4, out = new ImageData(w, h);
  for (let y = 0; y < h; y++) {
    const row = offset + (rawH > 0 ? h - 1 - y : y) * stride;
    for (let x = 0; x < w; x++) {
      let r, g, b;
      if (bpp === 24 || bpp === 32) { const o = row + x * (bpp / 8); b = v.getUint8(o); g = v.getUint8(o + 1); r = v.getUint8(o + 2); }
      else { const bit = x * bpp, byte = v.getUint8(row + (bit >> 3)), idx = (byte >> (8 - bpp - (bit & 7))) & ((1 << bpp) - 1); [r, g, b] = palette[idx] || [0, 0, 0]; }
      const o = (y * w + x) * 4; out.data[o] = r; out.data[o + 1] = g; out.data[o + 2] = b; out.data[o + 3] = 255;
    }
  }
  return out;
}
async function image(files, name) {
  const read = files.get(name);
  if (!read) return null;
  const bytes = await read();
  try { return await createImageBitmap(new Blob([bytes], { type: 'image/bmp' })); }
  catch { try { return await createImageBitmap(decodeBmp(bytes)); } catch { return null; } }
}
async function text(files, name) { const read = files.get(name); return read ? new TextDecoder('latin1').decode(await read()) : ''; }

function parseViscolor(source) {
  const colors = [];
  for (const line of source.split(/\r?\n/)) {
    const m = line.match(/^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (m) colors.push(`rgb(${m[1]},${m[2]},${m[3]})`);
  }
  // Winamp's own defaults for anything missing.
  const base = ['rgb(0,0,0)', 'rgb(24,33,41)', 'rgb(239,49,16)', 'rgb(206,41,16)', 'rgb(214,90,0)', 'rgb(214,102,0)', 'rgb(214,115,0)', 'rgb(198,123,8)', 'rgb(222,165,24)', 'rgb(214,181,33)', 'rgb(189,222,41)', 'rgb(148,222,33)', 'rgb(41,206,16)', 'rgb(50,190,16)', 'rgb(57,181,16)', 'rgb(49,156,8)', 'rgb(41,148,0)', 'rgb(24,132,8)', 'rgb(255,255,255)', 'rgb(214,214,222)', 'rgb(181,189,189)', 'rgb(160,170,175)', 'rgb(148,156,165)', 'rgb(150,150,150)'];
  return base.map((c, i) => colors[i] || c);
}
function parsePledit(source) {
  const get = key => source.match(new RegExp(`^\\s*${key}\\s*=\\s*(#?[0-9a-f]{6})`, 'im'))?.[1];
  const hex = (v, d) => v ? (v.startsWith('#') ? v : '#' + v) : d;
  return { normal: hex(get('Normal'), '#00ff00'), current: hex(get('Current'), '#ffffff'), normalBG: hex(get('NormalBG'), '#000000'), selectedBG: hex(get('SelectedBG'), '#0000c6') };
}

export async function loadWinampSkin(buffer, name = 'skin') {
  const files = await unzip(buffer);
  const names = ['main', 'cbuttons', 'titlebar', 'numbers', 'nums_ex', 'text', 'playpaus', 'monoster', 'posbar', 'volume', 'balance', 'shufrep'];
  const images = Object.fromEntries(await Promise.all(names.map(async n => [n, await image(files, n + '.bmp')])));
  if (!images.main) throw new Error('No main.bmp — not a classic Winamp skin');
  return {
    name: name.replace(/\.(wsz|zip)$/i, ''), images,
    viscolor: parseViscolor(await text(files, 'viscolor.txt')),
    pledit: parsePledit(await text(files, 'pledit.txt')),
  };
}

// ---- per-browser persistence (best effort: IndexedDB can be blocked) --------------------------
const DB = 'z31-alpine-deck', STORE = 'skins';
function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function saveSkinFile(name, buffer) {
  try { const db = await openDb(); await new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put({ name, buffer }, 'current'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); } catch { /* storage unavailable */ }
}
export async function loadSavedSkinFile() {
  try { const db = await openDb(); const value = await new Promise((res, rej) => { const r = db.transaction(STORE).objectStore(STORE).get('current'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); db.close(); return value || null; } catch { return null; }
}

// ---- drawing ---------------------------------------------------------------------------------
// text.bmp glyphs are 5x6; this is Winamp's character table.
const GLYPHS = (() => {
  const map = new Map(), rows = ['abcdefghijklmnopqrstuvwxyz"@', '0123456789….:()-\'!_+\\/[]^&%,=$#', 'åöä?*'];
  rows.forEach((row, y) => [...row].forEach((ch, x) => map.set(ch, [x * 5, y * 6])));
  map.set(' ', [150, 0]);
  return map;
})();
function glyph(c, skin, ch, x, y) {
  const at = GLYPHS.get(ch.toLowerCase()) || GLYPHS.get(' ');
  if (skin.images.text) c.drawImage(skin.images.text, at[0], at[1], 5, 6, x, y, 5, 6);
}
function drawText(c, skin, str, x, y, width, offset = 0) {
  c.save(); c.beginPath(); c.rect(x, y, width, 6); c.clip();
  if (skin.images.text) { const chars = [...str]; for (let i = 0; i < chars.length; i++) glyph(c, skin, chars[i], x + i * 5 - offset, y); }
  else { c.fillStyle = skin.pledit.normal; c.font = '7px monospace'; c.textBaseline = 'top'; c.fillText(str, x - offset, y - 1); }
  c.restore();
}
function digits(c, skin, seconds, y) {
  const img = skin.images.nums_ex || skin.images.numbers, t = Math.max(0, Math.floor(seconds));
  const m = Math.min(99, Math.floor(t / 60)), s = t % 60, ds = [Math.floor(m / 10), m % 10, Math.floor(s / 10), s % 10];
  [48, 60, 78, 90].forEach((x, i) => { if (img) c.drawImage(img, ds[i] * 9, 0, 9, 13, x, y, 9, 13); else { c.fillStyle = skin.pledit.normal; c.font = 'bold 12px monospace'; c.fillText(String(ds[i]), x, y + 11); } });
}

// info: {seconds, play:'play'|'pause'|'stop', title, scroll (px), kbps, khz, stereo, mono,
// volume 0..1, balance -1..1, position 0..1|null, spectrum Float32Array, peaks Float32Array, eq, pl}
export function drawWinampMain(c, skin, info) {
  const I = skin.images, Y = 0;
  c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, WINAMP_VIEW.width, WINAMP_VIEW.height);
  c.drawImage(I.main, 0, 0, 275, 116, 0, 0, 275, 116);
  // The titlebar and transport are separate sprites in classic .wsz skins.
  if (I.titlebar) c.drawImage(I.titlebar, 27, 0, 275, 14, 0, 0, 275, 14);
  if (I.cbuttons) {
    c.drawImage(I.cbuttons, 0, 0, 114, 18, 16, 88, 114, 18);
    c.drawImage(I.cbuttons, 114, 0, 22, 16, 136, 89, 22, 16);
  }
  if (I.playpaus) {
    const sx = info.play === 'play' ? 0 : info.play === 'pause' ? 9 : 18;
    c.drawImage(I.playpaus, sx, 0, 9, 9, 26, 28 + Y, 9, 9);
    if (I.playpaus.width >= 42) c.drawImage(I.playpaus, info.play === 'play' ? 39 : 36, 0, 3, 9, 24, 28 + Y, 3, 9);
  }
  if (info.play !== 'stop') digits(c, skin, info.seconds, 26 + Y);
  // Spectrum analyzer: 19 bars of 3 px in a 76 x 16 box, colored by row from viscolor.txt.
  const vx = 24, vy = 43 + Y, V = skin.viscolor;
  c.fillStyle = V[0]; c.fillRect(vx, vy, 76, 16);
  c.fillStyle = V[1]; for (let y = 1; y < 16; y += 2) for (let x = 1; x < 76; x += 2) c.fillRect(vx + x, vy + y, 1, 1);
  for (let b = 0; b < 19; b++) {
    const h = Math.round(Math.min(1, info.spectrum[b] || 0) * 16), x = vx + b * 4;
    for (let y = 16 - h; y < 16; y++) { c.fillStyle = V[2 + y]; c.fillRect(x, vy + y, 3, 1); }
    const peak = Math.round(Math.min(1, info.peaks?.[b] || 0) * 16);
    if (peak > 0) { c.fillStyle = V[23]; c.fillRect(x, vy + 16 - peak, 3, 1); }
  }
  // Marquee: long titles loop seamlessly through the 154 px window.
  const span = info.title.length * 5;
  if (span <= 154) drawText(c, skin, info.title, 111, 27 + Y, 154);
  else drawText(c, skin, info.title + info.title, 111, 27 + Y, 154, Math.floor(info.scroll) % span);
  drawText(c, skin, String(info.kbps).padStart(3).slice(-3), 111, 43 + Y, 15);
  drawText(c, skin, String(info.khz).padStart(2).slice(-2), 156, 43 + Y, 10);
  if (I.monoster) {
    c.drawImage(I.monoster, 29, info.mono ? 0 : 12, 27, 12, 212, 41 + Y, 27, 12);
    c.drawImage(I.monoster, 0, info.stereo ? 0 : 12, 29, 12, 239, 41 + Y, 29, 12);
  }
  if (I.volume) {
    const frame = Math.round(Math.min(1, Math.max(0, info.volume)) * 27);
    c.drawImage(I.volume, 0, frame * 15, 68, 13, 107, 57 + Y, 68, 13);
    if (I.volume.height >= 433) c.drawImage(I.volume, 0, 422, 14, 11, 107 + Math.round(info.volume * 54), 58 + Y, 14, 11);
  }
  if (I.balance) {
    const frame = Math.round(Math.min(1, Math.abs(info.balance)) * 27);
    c.drawImage(I.balance, 9, frame * 15, 38, 13, 177, 57 + Y, 38, 13);
    if (I.balance.height >= 433) c.drawImage(I.balance, 0, 422, 14, 11, 177 + Math.round((info.balance + 1) / 2 * 24), 58 + Y, 14, 11);
  }
  if (I.shufrep) {
    c.drawImage(I.shufrep, 0, info.eq ? 73 : 61, 23, 12, 219, 58 + Y, 23, 12);
    c.drawImage(I.shufrep, 23, info.pl ? 73 : 61, 23, 12, 242, 58 + Y, 23, 12);
  }
  if (I.posbar) {
    c.drawImage(I.posbar, 0, 0, 248, 10, 16, 72 + Y, 248, 10);
    if (info.position !== null && I.posbar.width >= 277) c.drawImage(I.posbar, 248, 0, 29, 10, 16 + Math.round(info.position * 219), 72 + Y, 29, 10);
  }
}
