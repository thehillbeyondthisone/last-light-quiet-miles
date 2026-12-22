# Technique deep dives

Focused guides for humans and coding agents. Each doc is self-contained enough to replicate the idea in another project.

| Technique | Doc | Primary code |
|-----------|-----|----------------|
| GPU rain + collision height texture | [collision-rain.md](./collision-rain.md) | `src/world/weather/createCollisionHeight.js`, `createCollisionRain.js` |
| Wet ground (ripples + planar reflection) | [wet-ground.md](./wet-ground.md) | `src/world/ground/createGround.js`, `src/tsl/rainRipples.js` |
| Car surface rain (procedural drops) | [car-surface-rain.md](./car-surface-rain.md) | `src/tsl/surfaceRain.js`, `src/world/car/applyCarSurfaceRain.js` |
| Z31 windshield refraction and run trails | [windshield-rain.md](./windshield-rain.md) | `src/z31/windshield.js`, `src/z31/windshieldTrails.js`, `src/tsl/windshieldRefraction.js` |
| Report-informed DMT vision | [dmt-vision.md](./dmt-vision.md) | `src/tsl/visionPattern.js`, `src/z31/skyRibbons.js`, `src/z31/echoCity.js` |
| Spatial light, unfolding architecture and drive pace | [spatial-atmosphere.md](./spatial-atmosphere.md) | `src/z31/lightMist.js`, `src/z31/unfoldingCity.js`, `src/z31/songDrive.js` |
| Spatial waveform, spectral silk and psychedelic folding | [spectral-ribbon.md](./spectral-ribbon.md) | `src/z31/spectralRibbon.js`, `src/tsl/spectralRibbon.js`, `src/z31/ribbonSignal.js` |
| Standalone botanical breathing room | [botanical-breathing.md](./botanical-breathing.md) | `src/tsl/botanicalBreathing.js`, `src/breathing-room/` |

The [README](../../README.md) and [AGENTS.md](../../AGENTS.md) remain the index.
