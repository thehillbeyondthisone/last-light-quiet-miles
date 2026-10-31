# Midnight Coast / XR Lite

An isolated edition for **standalone Meta Quest 3 in Quest Browser**. Each visitor
gets an independent drive. There is no shared multiplayer session.

Play and share: **https://midnight-coast-xr-lite.vercel.app/**

The full game's `index.html`, entry point, Vite configuration, graphics defaults,
settings and assets are preserved. Lite has its own `xr-lite.html`,
`src/xr-lite/`, `vite.xr-lite.config.js` and `dist-xr-lite/` build output.

## Play

Open the shared **HTTPS** link in Quest Browser. Sit facing forward and choose
**Enter VR**. Entry starts parked. Point either controller at the cabin's
**IGNITION** switch and pull the trigger, then do the same with **CRUISE**.

- Either thumbstick: throttle/brake and steering. Manual input releases route guidance.
- Grip near the steering wheel: hand steering; right trigger accelerates, left brakes.
- A / X: recenter while looking forward. B / Y: park immediately.
- Leaving VR or hiding the page parks the car.

Select Expressway & coast, Harbor streets or Alternate each lap before entering
VR. Route changes wait for the next junction. Copy link preserves that selection.
Comfort uses a 0.70 framebuffer scale and maximum fixed foveation; Clearer uses
0.85 and less foveation. Choose before entry. The runtime requests 72 Hz when
supported. This is a target, not a measured headset result.

Desktop: **Start drive**, **I** ignition, **C** cruise, **W/S** throttle/brake,
**A/D** steering, **Space** park, **R** recenter. Drag the scene to look around.

## Develop and build

```sh
npm run dev:xr-lite
# http://127.0.0.1:5197/xr-lite.html
npm run test:xr-lite
npm run build:xr-lite
npm run preview:xr-lite -- --port 5198
# In another terminal, check the built package:
npm run test:xr-lite:production
```

The ordinary `npm run dev` and `npm run build` still use the full game. The Lite
development server is local to the PC. A headset can use the deployed HTTPS link or
the [USB debugging and profiling setup](QUEST_USB.md), which forwards the server to
the headset's secure-context localhost. An ordinary LAN HTTP address cannot provide
a secure WebXR context.

Deploy **only the contents of `dist-xr-lite/`** to static HTTPS hosting. Its root
redirects to `xr-lite.html`. There is no server, account system or database.
`publicDir:false` prevents copying the full game's large asset directory into
the Lite package. The build includes project and Three.js MIT licenses.

## What it keeps and reduces

The existing meter-scale driving model, continuous 4.51 km expressway and
2.58 km harbor routes, speed planning, elevation and road footprint collisions
come from `state.js`, `journeyLayout.js` and `journeyGuide.js`. Controller rays,
wheel grabbing, seated recentering and parking use the existing `xr.js`.

Lite draws simplified instanced architecture and roads, coastal water, tunnel
and neon scenery, with a smaller Z31 cabin and a throttled instrument display.
The environment moves around the seated player, following the same inverse car
transform as the full journey. It uses Three's `WebGPURenderer` with the existing
WebGL2 XR compatibility backend. No custom GLSL is introduced.

There is no post stack, planar reflection capture, rear camera, collision-rain
pass, full city or cockpit model download, MilkDrop renderer, or bundled music.
Neon road colors are painted scenery, not planar reflections. Lite does not
change any of those systems in the full game.

## Verification and headset check

`tests/xr-lite-xr-smoke.mjs` checks desktop driving, real controller-ray actions,
stereo entry, steering takeover, recentering, parking, render budgets and asset
requests using IWER's Quest 3 emulator. Evidence is in
`evidence/xr-lite-tests.json`. Emulator code and its framebuffer adapter are
development-only and are eliminated from the published build.

`window.__xrLite.diagnostics()` exposes draw calls, triangles, render scale,
frame intervals, route and XR state for inspection. Browser frame intervals are
not GPU timings. Physical Quest 3 frame rate, thermal stability, appearance and
comfort still need a headset run, including a complete tunnel/coast lap in both
detail settings. Do not infer native 72 FPS from desktop emulation.

## Current published build

The Vercel production deployment is `READY`, from the local isolated static
build (uncommitted source), with no server framework. The public HTTPS browser
check passed without login, console errors or failed requests. The initial
scene submitted 23 desktop draws; Quest 3 stereo emulation submitted 53 draws
and about 20,000 triangles. Existing tests: 96 passed; both full and Lite builds
passed. Exact package sizes and hashes are in `evidence/xr-lite-build.json`;
deployment identity is in `evidence/xr-lite-deployment.json`.

The static app has no server functions, runtime log drain or monitoring service.
The public browser verification is recorded in
`evidence/xr-lite-production-tests.json`. Recheck a later publication with:

```sh
npm run test:xr-lite:production -- https://midnight-coast-xr-lite.vercel.app/
```
