# Collision rain — height texture + GPU compute

How Threejs-Punk renders thousands of rain streaks and ground splashes that **respect rooftops, props, and terrain** without CPU raycasts.

**Audience:** graphics programmers and coding agents porting this pattern.

**Source of truth:** [`createCollisionHeight.js`](../../src/world/weather/createCollisionHeight.js), [`createCollisionRain.js`](../../src/world/weather/createCollisionRain.js), [`collisionHideObjects.js`](../../src/world/weather/collisionHideObjects.js).

---

## Problem and approach

| Naive approach | Cost |
|----------------|------|
| Raycast each drop vs city mesh every frame | CPU-bound, does not scale to ~5000 instances |
| Ignore collision | Rain falls through buildings |

**Approach:** Treat collision as a **2D height field** in world XZ:

1. Once per frame (or every N frames), render a **top-down orthographic pass** into a texture. Each texel stores the **world Y** of the highest surface in that column.
2. On the GPU, **compute shaders** move drops and splashes; each step **samples** the height texture at the particle’s XZ.

This is the “hit area using a texture” pattern: the RT is not a painted mask from art — it is **generated from live geometry**.

---

## System diagram

```mermaid
flowchart LR
  subgraph cpuFrame [Main thread per frame]
    cam[Player camera]
    hide[Hide rain sky smoke planes]
    ortho[Ortho render overrideMaterial]
    rt[(Height RT 512² HalfFloat Nearest)]
    compute[renderer.compute rain + splash]
    draw[Instanced billboard draw layer 2]
    cam --> hide --> ortho --> rt
    rt --> compute --> draw
  end
  subgraph gpuSim [GPU compute]
    integrate[Integrate velocity]
    sampleY["floorY = texture(rt, getUV(xz)).y"]
    respawn[If below floor respawn aloft]
    integrate --> sampleY --> respawn
  end
  compute --> gpuSim
```

---

## Part 1 — Collision height pass

**File:** `createCollisionHeight.js`  
**Class:** `CollisionHeight`  
**Factory:** `createCollisionHeight({ scene, renderer, width, height, depth, resolution, cameraHeight })`

### Render target

- Size: `performanceProfile.collisionRainResolution` (default **512**).
- Format: **HalfFloat**, **nearest** min/mag filter, **no mipmaps** — avoids blending heights between texels at edges.

### Ortho volume

- Footprint: default **100 × 100** world units (`width`, `height`).
- Depth range: `depth` default **80** (near/far of ortho camera).
- Camera sits at **`cameraHeight`** (default **50**), looks at `(center.x, 0, center.z)`.
- **Center follows the player camera** XZ each update — only nearby geometry contributes.

### Override material

Every mesh in the scene (except temporarily hidden objects) renders with:

```javascript
this.material.outputNode = vec4(positionWorld, 1);
```

Rain simulation reads **`.y`** from the sampled texel as `floorHeight`. The full `positionWorld` is available if you extend the system (e.g. surface normals from MRT later).

### UV mapping (must stay consistent)

`getUV(worldPos)` — world XZ → `[0,1]²` relative to volume center.  
`getPosition(uvNode)` — inverse for debugging.

Compute shaders **must** use the same `getUV` as the pass that wrote the RT.

### Frame skip

`collisionRainFrameSkip` (default **1**): `update()` returns early on skipped frames. Compute still runs but reads a **slightly stale** height map — cheap tradeoff.

### Render loop integration

[`createRenderLoop.js`](../../src/runtime/createRenderLoop.js) calls **before** `world.rain.update`:

```javascript
world.collisionHeight?.update({
  camera,
  hideObjects: collectCollisionHideObjects(world),
});
```

Order matters: height RT must be current (or intentionally stale) before compute.

---

## Part 2 — Hide list (critical)

**File:** `collisionHideObjects.js`  
**Function:** `collectCollisionHideObjects({ rain, smoke, planes, sky })`

During the height pass, these are set `visible = false`:

| Object | Why |
|--------|-----|
| `rain.group` | Streaks would become “ground” |
| `sky.mesh` | Dome would cap the height map |
| `planes.group` | Flying geometry false floor |
| Each smoke `emitter.mesh` | Particles false floor |

If you add new **large transparent layers** (fullscreen quads, particle systems), add them here or exclude them via layers.

**Note:** Rain renders on **layer 4** (`RAIN_LAYER`); layers 1/2 are reserved for XR eyes. The height pass hides weather by visibility and clears empty texels to alpha zero.

---

## Part 3 — GPU rain and splashes

**File:** `createCollisionRain.js`  
**Entry:** `createCollisionRain({ scene, renderer, collisionHeight, camera, count, rainArea })`

### Buffers

- `instancedArray(activeCount, "vec3")` — positions, velocities.
- Splash: `vec4` impact position + age, and `vec3` surface normal.
- Default count: **5000** (`collisionRainCount`), clamped **[500, 5000]**.
- Four compute outputs also fit WebGL2 transform feedback. Native WebGPU pads `vec3` storage to `vec4`; vertex graphs explicitly select XYZ and readback removes padding.

### Camera-centered toroidal volume

Rain simulates in a box **in front of the camera**:

- `centerPos = cameraPos + cameraDir * cameraForwardOffset` (default offset **15**).
- Rain area default **60×60** (can differ from height map **100×100** — height map is slightly larger footprint).
- XZ **wrap** with `fract` so drops recycle without reallocating when the camera moves.

### Compute: particle update

Pseudocode matching the TSL graph:

```
impactAge += deltaSeconds
velocity.xz approaches wind + a small coherent flutter
velocity.y = size-dependent fall speed in meters/second
position += velocity * deltaSeconds
wrap XZ around centerPos in rainArea
sample current and swept-midpoint collision heights
if position crosses a valid surface:
  save impact position + normal; set impactAge = 0
if below surface:
  respawn in a fresh column above its roof
```

Uses TSL **`If(...)`** inside `Fn(() => ...).compute(activeCount)`.

### Impact water

- Horizontal **5-frame** atlas: `/textures/water-splash.webp`.
- Crown animation starts only when its falling drop crosses a surface. No independent random splash timer.
- Rings expand from the same impact position, aligned to the local height-field normal. Height discontinuities are excluded from slope estimation.
- Crowns fade over about 0.29 seconds; rings over about 0.59 seconds. Both fade with distance.
- `setSurfaceVelocity(x, z)` advects impacts with the moving road in the car-relative Z31 scene.
- **Opacity uses `.r`** — asset has no real alpha (documented in source).

### Draw

- Three instanced draws: falling drops, crown sprites, surface rings. One compute update feeds all three.
- Streaks project both shutter endpoints before constructing their screen-space width. Forward travel produces perspective expansion; a sideways glance produces lateral streaks. Air-wind response is smoothed separately from immediate vehicle/frame motion, and tracked/walk translation contributes to relative exposure.
- Size, exposure, diameter, caustic lobes and coherent gust sheets vary across drops. Rain visibility depends on illumination, with faint subpixel drops contributing less opacity. It fades near the camera and at 20–48 m.
- A bounded light list samples nearby real lamp colours and headlight cones at 10 Hz. This is an illumination approximation, with no extra render target.
- Crowns use **`billboarding()`**; rings use a tangent basis from the impact normal.
- `depthWrite: false`, `transparent: true`, `toneMapped: false`.
- **`frustumCulled = false`** — instances live in world space.

### Render layer and post

- `RAIN_LAYER = 4`; main camera enables this layer.
- The factory defaults to **`useDedicatedPass: false`** for the upstream world. Z31's `createAtmosphere` opts into the existing half-resolution, depth-aware weather pass. Depth fade uses the actual particle position separately for each XR eye.
- GTAO pre-pass disables rain layer so streaks do not corrupt AO.

---

## Part 4 — Wiring in the world

[`createWorld.js`](../../src/world/createWorld.js) when `FEATURES.rain`:

1. `collisionHeight = createCollisionHeight({ scene, renderer })`
2. `rain = await createCollisionRain({ scene, renderer, collisionHeight, camera })`

World export exposes `collisionHeight` and `rain` for the render loop and inspector.

Warmup also calls `collisionHeight.update` with the same hide list ([`warmup.js`](../../src/runtime/warmup.js)).

---

## Performance knobs

From [`performanceProfile.js`](../../src/platform/performanceProfile.js):

| Key | Default | Effect |
|-----|---------|--------|
| `collisionRainResolution` | 512 | Height RT size |
| `collisionRainFrameSkip` | 1 | Skip height renders |
| `collisionRainCount` | 5000 | Compute + instance count |
| `driveRainCount` | 3600 / mobile 1600 | Z31 pool capacity |
| `rainShutterSeconds` | 1/48 | Velocity streak exposure |
| `rainLightCount` | 4 / mobile 2 | Maximum sampled scene lights |
| `rainLightUpdateHz` | 10 | Light-list update rate |

Z31 uses a 24×48 m rain footprint with a 12 m spawn height around the seated view, a 256² height map updated every third frame, and a half-resolution weather pass. Roof respawns still clear the sampled geometry. Reduced effects retains falling rain at half density. Streaks retain a broad illumination floor and a minimum projected width so the reduced-resolution composite remains readable between lamps. Its wet-road material confines ripple distortion to standing water and suppresses it on covered road. Glass uses a separate bounded bead pool (360 / mobile 180), updated at 30 / 20 Hz, with volume-conserving coalescence, gravity, airflow and local wiper removal.

The velocity/exposure and lighting treatment is inspired by [Garg and Nayar's rain-streak work](https://www1.cs.columbia.edu/CAVE/publications/pdfs/Garg_TOG06.pdf); this implementation uses inexpensive analytic streaks rather than their measured texture database. Z31's [windshield water](./windshield-rain.md) refracts current beauty/weather targets in a separate reduced-resolution pass.

Verification: `npm test`, `npm run build`, `node tests/atmosphere.mjs`, and `node tests/cinematic-browser.mjs`. With Vite running at `http://127.0.0.1:5199`, `node tests/rain-gpu-browser.mjs` exercises native WebGPU and WebGL2 on a roof-and-ramp fixture. Override that fixture server using `RAIN_TEST_URL`.

Tuning guide:

- **GPU bound:** lower count, increase frame skip, lower resolution (384).
- **Rain through roofs:** check hide list; verify nearest filtering; ensure height pass runs before compute.
- **Popping at volume edge:** increase `width/height` of height volume or rain area together.

---

## Replication checklist (minimal port)

Use this as an agent task list:

- [ ] Create ortho top-down camera + RT (half-float, nearest).
- [ ] Override material outputting world position (or at least Y via MRT).
- [ ] Center volume on camera XZ each frame.
- [ ] Hide non-geometry contributors from that pass.
- [ ] Implement `getUV(worldXZ)` shared between pass and compute.
- [ ] Compute: integrate, sample Y, respawn with GPU branch.
- [ ] Instanced billboard draw; optional splashes with same height sample.
- [ ] Integrate update order: **height → compute → scene render**.
- [ ] Expose resolution / count / frame skip as config.

---

## History in this repo

Commit **`89e766f`** (“rain update”) replaced the older streak-only implementation with `createCollisionHeight` + `createCollisionRain` (~650 lines added, `createRainStreaks.js` removed). That change is the reference architecture documented here.

---

## Related docs

- [README — Collision rain](../../README.md#collision-rain--the-height-hit-texture)
- [AGENTS.md — Recipe A](../../AGENTS.md#a-gpu-rain-that-respects-geometry-height-hit-texture)
- [AGENTS.md — Hard constraints](../../AGENTS.md#hard-constraints)
