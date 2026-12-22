import * as T from 'three/webgpu';
import {createCockpit} from '../../src/z31/cockpit.js';
import {createFrameStats} from '../../src/z31/frameStats.js';
import {createRecursiveHighway} from './recursiveHighway.js';
import {createRecursiveLattice} from './recursiveLattice.js';
import {createEngulfingLattice} from './engulfingLattice.js';
import {carFootprint} from './driveSafety.js';
import {resolveSurfaceDriveStep, surfaceDrivePose} from './surfaceDrive.js';

const low = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const scene = new T.Scene(); scene.background = new T.Color('#11191d'); scene.fog = new T.FogExp2('#202824', .004);
const camera = new T.PerspectiveCamera(70, innerWidth / innerHeight, .06, 450);
const renderer = new T.WebGPURenderer({antialias: true});
renderer.setPixelRatio(Math.min(devicePixelRatio, low ? 1 : 1.5)); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !low; renderer.shadowMap.type = T.PCFShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
document.body.appendChild(renderer.domElement); await renderer.init();
scene.add(new T.HemisphereLight(0xd1e2e3, 0x332116, 1.5));
const sun = new T.DirectionalLight(0xffd5a0, 3.6); sun.castShadow = !low;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, {left: -35, right: 35, top: 40, bottom: -25, far: 180}); sun.shadow.bias = -.0004;
scene.add(sun.target, sun);
const passageLight = new T.PointLight(0xffb55a, 75, 48, 1.3); scene.add(passageLight);
const rigLight = new T.PointLight(0xa3c6d0, 5, 6, 1.2);
const roadRoot = new T.Group(); scene.add(roadRoot);
function box(w, h, d, x, y, z, material) {
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), material); mesh.position.set(x, y, z); roadRoot.add(mesh); return mesh;
}
const earth = new T.MeshStandardNodeMaterial({color: 0x282924, roughness: 1}); box(300, .3, 480, 0, -.3, -140, earth);
const asphalt = new T.MeshStandardNodeMaterial({color: 0x232927, roughness: .87}); box(8.2, .08, 440, 0, -.08, -140, asphalt);
const lineMat = new T.MeshStandardNodeMaterial({color: 0xcdb281, emissive: 0x5f3810, emissiveIntensity: .24, roughness: .8});
box(.065, .015, 440, -3.8, .015, -140, lineMat); box(.065, .015, 440, 3.8, .015, -140, lineMat);
for (let z = 65; z > -350; z -= 8) box(.1, .02, 3, 0, .02, z, lineMat);
const cockpit = createCockpit(scene, []); cockpit.setQuality(!low);
const rig = new T.Group(); scene.add(rig); rig.add(cockpit.car, camera, rigLight); rigLight.position.set(0, 1.5, .2);
camera.position.set(-.34, 1.18, .38); camera.rotation.order = 'YXZ';
const highway = createRecursiveHighway(scene, {low}), lattice = createRecursiveLattice(scene, {low});
const enclosure = createEngulfingLattice(scene, {low});
const ui = Object.fromEntries(['drive', 'reset', 'motion', 'mode', 'stats', 'phase', 'progress'].map(id => [id, document.getElementById(id)]));
let speed = 0, cruise = true, heading = 0, lateral = 0, yaw = 0, pitch = .02, drag = null;
let worldTime = 0, motion = true, mode = low ? 2 : 3, engulfment = 0, travel = 0, edgeContact = false, support = null;
const keys = new Set(), stats = createFrameStats({capacity: 600});
const up = new T.Vector3(), forward = new T.Vector3();
let last = performance.now(), frames = 0;
const syncButtons = () => {ui.drive.textContent = cruise ? 'Pause cruise' : 'Start cruise'; ui.motion.textContent = motion ? 'Freeze fractals' : 'Resume fractals';};
function reset() {
  heading = 0; lateral = 0; speed = 0; cruise = true; yaw = 0; pitch = .02;
  travel = 0; worldTime = 0; engulfment = 0; motion = true; edgeContact = false; keys.clear(); stats.reset(); syncButtons(); updateWorld(true); syncPhase();
}
function setMode(level) {
  mode = Number(level); lattice.setMode(mode); mode = lattice.diagnostics().mode;
  highway.setMode(mode); enclosure.setMode(mode); roadRoot.visible = !mode; ui.mode.value = String(mode); stats.reset(); updateWorld(); syncPhase();
}
function syncPhase() {
  const frame = highway.frame(), normalY = support?.normal.y ?? 1;
  const section = normalY < -.65 ? 'ON THE CEILING' : Math.abs(normalY) < .65 ? 'CLIMBING THE WALL' : 'INTO THE SMALLER HIGHWAY';
  ui.phase.textContent = mode ? `RECURSION ${String(frame.depth + 1).padStart(2, '0')} / ${section}` : 'BASELINE / ORDINARY ROAD';
  ui.progress.style.width = `${mode ? frame.fraction * 100 : 0}%`;
}
function updateWorld(seek = false) {
  if (motion || seek) engulfment = Math.max(T.MathUtils.smoothstep(Math.abs(travel), 2, 24), T.MathUtils.smoothstep(worldTime, .5, 7));
  highway.update(worldTime, engulfment, travel);
  const frame = highway.frame(); lattice.update(worldTime, engulfment, 0, frame);
  support = surfaceDrivePose(frame.u, lateral, heading, {low});
  enclosure.update({time: worldTime, amount: engulfment, travel, frame, carPose: support});
  if (mode) {
    // Position and roll/pitch all come from the same surface as the pavement.
    // One uniform scale normalizes the world and car together at every level.
    rig.position.copy(support.position).multiplyScalar(frame.normalizationScale);
    rig.quaternion.copy(support.quaternion); rig.scale.setScalar(support.scale * frame.normalizationScale);
  } else {rig.position.set(lateral, 0, 0); rig.rotation.set(0, heading, 0); rig.scale.setScalar(1);}
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  up.set(0, 1, 0).applyQuaternion(rig.quaternion); forward.set(0, 0, -1).applyQuaternion(rig.quaternion);
  passageLight.position.copy(rig.position).addScaledVector(up, 6).addScaledVector(forward, 15);
  sun.position.copy(rig.position).add(new T.Vector3(-18, 42, 20)); sun.target.position.copy(rig.position).add(new T.Vector3(0, 5, -50));
  roadRoot.position.z = ((travel % 8) + 8) % 8;
  rig.updateMatrixWorld(true); camera.updateMatrixWorld(true);
}
function applyPose(x, virtualZ, requestedHeading = heading) {
  const safe = resolveSurfaceDriveStep({lateral: x, travel: 18 - virtualZ, heading: requestedHeading}, 0);
  lateral = safe.lateral; heading = safe.heading; travel = safe.travel; edgeContact = safe.contact;
}
function step(dt, {throttle = 0, steer = 0} = {}) {
  dt = Math.min(.05, Math.max(0, Number(dt) || 0));
  if (throttle > 0) {cruise = false; speed = Math.min(22, speed + dt * 5);}
  else if (throttle < 0) {cruise = false; speed = Math.max(-5, speed - dt * 9);}
  else speed += ((cruise ? 10 : 0) - speed) * Math.min(1, dt * 2);
  let requestedHeading = T.MathUtils.clamp(heading + steer * dt * speed * .025, -.3, .3);
  if (!steer) requestedHeading *= Math.exp(-dt * 1.4);
  const safe = resolveSurfaceDriveStep({lateral, travel, heading}, speed * dt, {heading: requestedHeading});
  travel = safe.travel; lateral = safe.lateral; heading = safe.heading; edgeContact = safe.contact;
  cockpit.wheel.rotation.z = steer * .4;
  if (motion) worldTime += dt;
  updateWorld();
}
reset(); setMode(mode);
ui.mode.onchange = event => setMode(event.target.value); ui.reset.onclick = reset;
ui.drive.onclick = () => {cruise = !cruise; syncButtons();}; ui.motion.onclick = () => {motion = !motion; syncButtons();};
addEventListener('keydown', event => {
  if (/INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return;
  keys.add(event.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  if (event.code === 'KeyR' && !event.repeat) reset();
});
addEventListener('keyup', event => keys.delete(event.code));
addEventListener('blur', () => {keys.clear(); drag = null; cruise = false; syncButtons();});
renderer.domElement.addEventListener('pointerdown', event => {drag = [event.clientX, event.clientY]; renderer.domElement.setPointerCapture(event.pointerId);});
renderer.domElement.addEventListener('pointermove', event => {
  if (!drag) return;
  yaw -= (event.clientX - drag[0]) * .004; pitch -= (event.clientY - drag[1]) * .003;
  pitch = T.MathUtils.clamp(pitch, -.5, .75); drag = [event.clientX, event.clientY];
});
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) renderer.domElement.addEventListener(event, () => {drag = null;});
addEventListener('resize', () => {camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);});
document.addEventListener('visibilitychange', () => {last = performance.now(); stats.reset();});
function supportDiagnostics() {
  return {contactsSpace: 'canonical', position: support.position.toArray(), quaternion: support.quaternion.toArray(), scale: support.scale,
    normal: support.normal.toArray(), tangent: support.tangent.toArray(), right: support.right.toArray(), supportNormal: support.supportNormal.toArray(),
    wheelContacts: support.wheelContacts, maximumWheelGap: support.maximumWheelGap, minimumWheelGap: support.minimumWheelGap,
    wheelResidual: support.wheelResidual, maximumBodyAnchorGap: support.maximumBodyAnchorGap,
    maximumSuspensionDeflection: support.maximumSuspensionDeflection,
    minimumFloorGap: support.minimumFloorGap, rideLift: support.rideLift, floorSamples: support.floorSamples};
}
window.__bronzeTest = {
  ready: true, math: T, scene, camera, renderer, rig, fractalRoot: lattice.root, engulfingRoot: enclosure.root, reset, setMode, stats,
  diagnostics: () => ({mode, instances: lattice.diagnostics().instances + enclosure.diagnostics().cubes, lattice: lattice.diagnostics(), highway: highway.diagnostics(), recursion: highway.frame(),
    enclosure: enclosure.diagnostics(), support: supportDiagnostics(), worldTime, motion, engulfment, travel, lateral, heading, edgeContact, position: rig.position.toArray(),
    renderPosition: rig.position.toArray(), virtualPosition: [lateral, 0, 18 - travel], quaternion: rig.quaternion.toArray(), speed, cruise,
    collision: carFootprint({x: lateral, z: 0, heading}), backend: renderer.backend.constructor.name, stats: stats.summary(), calls: renderer.info.render.calls}),
  collisionSurfaces: () => [...highway.collisionSurfaces(), ...lattice.collisionSurfaces(), ...enclosure.collisionSurfaces()],
  setPose(x, z, look = 0) {applyPose(x, z); yaw = look; speed = 0; cruise = false; syncButtons(); updateWorld(true); syncPhase();},
  setTravel(distance) {travel = Number.isFinite(distance) ? distance : 0; updateWorld(true); syncPhase();},
  setHeading(value) {applyPose(lateral, 18 - travel, value); updateWorld();},
  setCruise(value) {cruise = Boolean(value); syncButtons();}, setMotion(value) {motion = Boolean(value); syncButtons();},
  setTime(value) {worldTime = Math.max(0, Number(value) || 0); updateWorld(true); syncPhase();},
  debugStep(dt, controls) {step(dt, controls); syncPhase();},
};
renderer.setAnimationLoop(() => {
  const now = performance.now(), ms = now - last, dt = Math.min(ms / 1000, .05); last = now; stats.add(ms); frames++;
  step(dt, {throttle: keys.has('KeyW') || keys.has('ArrowUp') ? 1 : keys.has('KeyS') || keys.has('ArrowDown') ? -1 : 0,
    steer: (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)});
  renderer.render(scene, camera);
  if (frames % 20 === 0) {
    syncPhase(); ui.stats.textContent = `${stats.fps} fps · ${stats.meanMs.toFixed(1)} ms · ${lattice.diagnostics().instances + enclosure.diagnostics().cubes} forms · ${Math.round(speed * 3.6)} km/h`; syncButtons();
  }
});
