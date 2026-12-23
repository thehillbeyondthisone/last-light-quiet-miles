import './style.css';
import {PUBLIC_BUILD} from '../platform/publicBuild.js';

const presets = {
  nsane: {number:'01', title:'NSANE', suffix:'(REDUX)', category:'SLOPGOTT / MIDNIGHT COAST', description:'The tape sets the pace out of East Port. Follow the tunnel lights to the water and listen for the click at the end of side A.', tags:['3:58 cassette','Guided drive'], href:'/?drive=nsane', image:'nsane', alt:"The Z31's illuminated digital cockpit on a neon-lit expressway at night"},
  coast: {number:'02', title:'Midnight Coast', category:'THE LONG WAY HOME', description:'Take the expressway or drift through the harbor streets. Both roads lead to Bay Rest, where you can park facing the water and put on a tape.', tags:['4.51 km expressway','2.58 km local'], href:'/?scene=journey', image:'coast', alt:'The Z31 cockpit beneath warm lights in the Midnight Coast tunnel'},
  'east-port': {number:'03', title:'East Port', category:'THE HARBOR BLOCK STUDY', description:'A short harbor block with rain-lit shopfronts and service alleys. Explore the city scenery that opens the Midnight Coast drive.', tags:['170 m block','Service alleys'], href:'/?scene=east-port', image:'east-port', alt:'The Z31 driving past illuminated East Port shopfronts in the rain'},
  yokohama: {number:'05', title:'Yokohama Waterfront', category:'横浜 / JAPAN', description:'Follow the shop lights through Minato Mirai. On International Bridge, look right for Cosmo Clock turning above the channel.', tags:['3.52 km circuit','Three starting points'], href:'/?scene=yokohama', image:'yokohama-city', alt:'View from the Z31 driving through Yokohama at night'},
  upstream: {number:'04', title:'Original Alley', category:'BACK TO THE BEGINNING', description:'The original Threejs-Punk alley through a Z31 windshield. Neon, wet pavement and the familiar glow of the digital dash.', tags:['Original scene','Neon & rain'], href:'/?scene=upstream', image:'upstream', alt:'The Z31 parked in the original neon alley with reflections on wet pavement'},
};
const $ = selector => document.querySelector(selector);
if (PUBLIC_BUILD) {
  // No local server, NSANE recording or original alley on the public site.
  for (const key of ['nsane', 'upstream']) { delete presets[key]; $('[data-preset="' + key + '"]').remove(); }
  document.querySelectorAll('.garage, .activity, footer a, [href*="drive-atlas"], #hero-edition').forEach(element => { element.style.display = 'none'; });
  const credits = document.createElement('span');
  credits.innerHTML = 'CREDITS: <a href="/props/CREDITS.txt">3D models</a> <i>/</i> <a href="/audio-credits.html">Engine audio</a> <i>/</i> <a href="/yokohama/credits.html">Yokohama map</a> <i>/</i> <a href="/notices/upstream-MIT.txt">Original demo code</a>';
  $('footer').append(credits);
  $('#route-archive summary').textContent = 'Early experiment · East Port';
}
const defaultPreset = PUBLIC_BUILD ? 'coast' : 'nsane';
const storageKey = 'z31.launcher.preset';
const carKey = 'z31.launcher.car';
const carPicker = $('#drive-car');
try { carPicker.value = localStorage.getItem(carKey) === 'original' ? 'original' : 'master'; } catch { carPicker.value = 'master'; }
function updateDriveLink(preset) {
  $('#launch-drive').href = preset.href + (carPicker.value === 'master' ? '&car=master' : '');
  const harbor = preset === presets.yokohama;
  $('#harbor-starts').hidden = !harbor;
  $('#launch-note').hidden = harbor;
  if (harbor) {
    $('#launch-bridge').href = $('#launch-drive').href + '&start=international-bridge';
    $('#launch-shops').href = $('#launch-drive').href + '&start=kaigan-dori';
  }
}
const title = $('#preset-title');
function selectPreset(key) {
  const preset = presets[key];
  if (!Object.hasOwn(presets,key)) return;
  if ($('#route-archive [data-preset="'+key+'"]')) $('#route-archive').open = true;
  document.querySelectorAll('[data-preset]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.preset === key)));
  title.replaceChildren(document.createTextNode(preset.title));
  if (preset.suffix) { const suffix = document.createElement('span'); suffix.textContent = ` ${preset.suffix}`; title.append(suffix); }
  const side = key==='yokohama'?'B':key==='coast'||key==='nsane'?'A':null;
  $('#preset-number').textContent = side?'SIDE '+side:'ARCHIVE';
  $('#hero-edition b').textContent = preset.number;
  $('.tape-label b').textContent = side||'–';
  $('#preset-category').textContent = preset.category;
  $('#preset-description').textContent = preset.description;
  $('#preset-tags').replaceChildren(...preset.tags.map(tag => { const item = document.createElement('li'); item.textContent = tag; return item; }));
  updateDriveLink(preset);
  $('#drive-image').src = `/launcher/${preset.image}.${side==='B'?'jpg':'png'}`;
  $('#drive-image').alt = preset.alt;
  const harbor = key === 'yokohama';
  $('.hero-copy').hidden = harbor;
  $('#map-source').hidden = !harbor;
  $('.hero').classList.toggle('harbor-preview', harbor);
  try { localStorage.setItem(storageKey, key); } catch { /* Storage can be disabled in a private browser. */ }
}
let saved = defaultPreset;
try { saved = localStorage.getItem(storageKey) || saved; } catch { /* Default works without storage. */ }
selectPreset(Object.hasOwn(presets,saved) ? saved : defaultPreset);
document.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click', () => selectPreset(button.dataset.preset)));
carPicker.addEventListener('change', () => {
  try { localStorage.setItem(carKey, carPicker.value); } catch { /* Selection works without storage. */ }
  const key = document.querySelector('[data-preset][aria-pressed="true"]').dataset.preset;
  updateDriveLink(presets[key]);
});
function updateClock() {
  const now = new Date();
  $('#local-clock').textContent = now.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', hour12:false});
  $('#local-clock').dateTime = now.toISOString();
}
updateClock();
setInterval(updateClock, 30_000);

const actionNames = {build:'Rebuild', 'quest-full':'Full Z31 connection', 'quest-lite':'XR Lite connection'};
let available = false, pending = false, job = null, pollTimer, refreshing = false, actionEpoch = 0;
function controls() {
  const busy = pending || job?.state === 'running';
  document.querySelectorAll('[data-local-action]').forEach(button => { button.disabled = !available || busy; });
  $('#quest-mode').disabled = busy;
  carPicker.disabled = busy;
  document.querySelectorAll('#launch-drive, [data-build-link]').forEach(link => {
    if (busy) link.setAttribute('aria-disabled', 'true'); else link.removeAttribute('aria-disabled');
  });
  $('#service-state').dataset.state = available ? busy ? 'busy' : 'ready' : 'offline';
  $('#service-label').textContent = available ? busy ? 'Local tools working' : 'Local server ready' : 'Local tools offline';
}
function showJob(next) {
  job = next;
  if (!job) return;
  $('#job-details').hidden = false;
  $('#job-output').textContent = job.output || 'Starting…';
  const name = actionNames[job.action] || 'Local action';
  if (job.state === 'running') $('#action-status').textContent = `${name} in progress. You can follow the activity log below.`;
  else if (job.state === 'failed') {
    $('#action-status').textContent = `${name} failed. ${job.error || 'See the activity log for details, then try again.'}`;
    $('#job-details').open = true;
  } else if (job.state === 'succeeded') {
    $('#action-status').textContent = job.action === 'build' ? 'Build ready. Choose your drive and enter the night.' : `${name} ready. In Quest Browser, sit facing forward and choose Enter VR.`;
  }
}
async function jsonRequest(url, options = {}) {
  const response = await fetch(url, {...options, cache:'no-store', signal:AbortSignal.timeout(5000)});
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.error || 'Local tools are unavailable. Open Launch Midnight Z31.cmd or run npm start.');
  return body;
}
function scheduleRefresh() {
  clearTimeout(pollTimer);
  if (!document.hidden) pollTimer = setTimeout(refresh, job?.state === 'running' ? 1000 : 12_000);
}
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  const epoch = actionEpoch;
  try {
    const status = await jsonRequest('/api/launcher/status');
    if (epoch !== actionEpoch) return;
    available = status.available === true;
    if (!available) throw new Error('Local launcher tools are unavailable.');
    const builtAt = status.build?.builtAt && new Date(status.build.builtAt);
    $('#build-status').textContent = builtAt && !Number.isNaN(builtAt.valueOf()) ? `Built ${builtAt.toLocaleString([], {month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'})}.` : 'No build yet. Rebuild to get ready.';
    if (!pending) showJob(status.job);
    if (!status.job && !pending) $('#action-status').textContent = 'Choose a drive. Bring your own sense of direction.';
  } catch {
    if (epoch !== actionEpoch) return;
    available = false;
    $('#build-status').textContent = 'Open the local launcher to rebuild.';
    $('#action-status').textContent = 'For USB and rebuilds, open Launch Midnight Z31.cmd or run npm start.';
  } finally { refreshing = false; controls(); scheduleRefresh(); }
}
async function runAction(action) {
  if (!available || pending || job?.state === 'running') return;
  actionEpoch++;
  pending = true; clearTimeout(pollTimer); controls();
  $('#action-status').textContent = `Starting ${actionNames[action].toLowerCase()}…`;
  try {
    const result = await jsonRequest('/api/launcher/actions', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action})});
    showJob(result.job);
    $('#job-details').open = true;
  } catch (error) {
    $('#action-status').textContent = error.message;
  } finally { pending = false; controls(); scheduleRefresh(); }
}
document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => runAction(button.dataset.action)));
$('#connect-quest').addEventListener('click', () => runAction($('#quest-mode').value));
$('#quest-mode').addEventListener('change', () => {
  $('#quest-note').textContent = $('#quest-mode').value === 'quest-full' ? 'Connect USB, wake the headset and allow debugging. Enter VR inside Quest Browser.' : 'A lighter standalone experience. Connect USB and allow debugging, then enter VR inside Quest Browser.';
});
document.querySelectorAll('#launch-drive, [data-build-link]').forEach(link => link.addEventListener('click', event => {
  if (link.getAttribute('aria-disabled') === 'true') event.preventDefault();
}));
document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(pollTimer); else if (!PUBLIC_BUILD) refresh(); });
if (PUBLIC_BUILD) { available = false; controls(); } else refresh();
