/**
 * Runtime performance toggles. Defaults favor optimized settings; flip individual
 * flags in dev via `window.__app.perf` to A/B test FPS impact.
 */
import {
  isAppleMobile,
  isMobileDevice,
  isSafari,
} from "./deviceLayout.js";

export const performanceProfile = {
  adaptiveDpr: true,
  maxPixelRatio: 1.5,

  carSurfaceRain: true,
  carSurfaceRainFadeStart: 20,
  carSurfaceRainFadeEnd: 32,

  groundReflection: true,
  groundResolutionScale: 0.5,
  groundReflectionFrameSkip: 1,
  // Echo City reuses those reflection passes; fade its facade work locally.
  echoCityRadius: 38,
  milkdropWidth: 384,
  milkdropHeight: 216,
  milkdropUpdateHz: 24,
  milkdropLowWidth: 256,
  milkdropLowHeight: 144,
  milkdropLowUpdateHz: 12,
  // Procedural skyline: shared batches, local fade and throttled spectrum upload.
  reactiveCityBuildings: 12,
  reactiveCityDistance: 95,
  reactiveCityLowDistance: 55,
  reactiveCityUpdateHz: 30,
  reactiveCityLowUpdateHz: 15,
  // Journey scenery is authored in spatial batches; visibility updates at 5 Hz.
  journeyDistance: 360,
  journeyLowDistance: 220,
  journeyLifeDistance: 420,
  journeyLifeLowDistance: 180,
  roadDelineatorCount: 240,
  roadDelineatorDistance: 130,
  roadDelineatorLowDistance: 75,
  // Local scattering and lit architectural forms share the beauty/reflection
  // draws. Bound their visible instances rather than adding full-screen passes.
  lightMistCount: 12,
  lightMistLowCount: 5,
  lightMistDistance: 150,
  lightMistLowDistance: 80,
  lightMistUpdateHz: 10,
  unfoldingCityCount: 12,
  unfoldingCityDistance: 210,
  unfoldingCityLowDistance: 95,
  // Existing skyline materials, folded aurora and canopy; no new passes.
  echoPulseLowDistance: 420,
  skylineReactionDistance: 1250,
  skylineReactionLowDistance: 800,
  skylineReactionUpdateHz: 20,
  skylineReactionLowUpdateHz: 10,
  skyRibbonDistance: 1400,
  skyRibbonLowDistance: 950,
  skyCanopyRadius: 850,
  // Fine DMT engraving shares the existing surface/sky draws. Mobile keeps
  // the broad geometry; reduced quality also removes the canopy entirely.
  dmtFineDetail: true,
  dmtSurfaceRelief: true,
  dmtReliefDistance: 65,
  dmtLowReliefDistance: 24,

  bloom: true,
  motionBlur: false,
  motionBlurResolutionScale: 0.75,
  bloomResolutionScale: 0.5,
  // Off by default on all devices — enable only via Development Mode inspector.
  dof: false,
  lensflare: true,
  lensflareResolutionScale: 0.5,
  smaa: true,

  // GTAO — half-res by default; toggle via inspector / __app.perf for FPS A/B.
  ao: true,
  aoResolutionScale: 0.5,
  aoSamples: 6,
  aoRadius: 0.4,
  aoScale: 1.7,
  aoThickness: 1,
  aoDistanceExponent: 1,
  aoDistanceFallOff: 1,

  lensflareBlurRadius: 4,

  smokeEnabled: true,
  exhaustCount: 50,
  ambientCount: 40,

  planeEnabled: true,

  billboardsEnabled: true,

  collisionRainResolution: 512,
  collisionRainFrameSkip: 1,
  collisionRainCount: 5000,
  driveRainCount: 3600,
  rainShutterSeconds: 1 / 48,
  rainLightCount: 4,
  rainLightUpdateHz: 10,
  windshieldBeadCount: 520,
  windshieldBeadUpdateHz: 30,
  windshieldResolutionScale: 0.75,
  windshieldTrailWidth: 384,
  windshieldTrailHeight: 160,
  windshieldRefractionStrength: 0.012,
  wiperWaterSegments: 96,
  wiperWaterBeads: 12,
  rainPassResolutionScale: 0.5,
  roadMistCount: 32,
};

/**
 * Device-specific budgets. Call once at boot, before createRenderer().
 * - DoF stays off everywhere (see performanceProfile.dof); enable via inspector.
 * - All phones/tablets: lensflare + billboards off (too expensive / unstable on mobile GPUs).
 * - Apple mobile / Safari: cap DPR, disable adaptive resize and SMAA
 *   (resize + concurrent compile + extra passes freeze Safari WebGPU).
 */
export function applyDevicePerformanceDefaults() {
  if (!isMobileDevice()) {
    if (isSafari()) {
      performanceProfile.adaptiveDpr = false;
    }
    return;
  }

  performanceProfile.lensflare = false;
  performanceProfile.motionBlurResolutionScale = 0.5;
  performanceProfile.billboardsEnabled = false;
  performanceProfile.ao = false;
  performanceProfile.dmtFineDetail = false;
  performanceProfile.dmtSurfaceRelief = false;
  performanceProfile.lightMistCount = performanceProfile.lightMistLowCount;
  performanceProfile.unfoldingCityCount = 5;
  performanceProfile.driveRainCount = 1600;
  performanceProfile.rainLightCount = 2;
  performanceProfile.windshieldBeadCount = 280;
  performanceProfile.wiperWaterSegments = 64;
  performanceProfile.wiperWaterBeads = 8;
  performanceProfile.windshieldBeadUpdateHz = 20;
  performanceProfile.windshieldResolutionScale = 0.5;
  performanceProfile.windshieldTrailWidth = 256;
  performanceProfile.windshieldTrailHeight = 108;
  performanceProfile.milkdropWidth = performanceProfile.milkdropLowWidth;
  performanceProfile.milkdropHeight = performanceProfile.milkdropLowHeight;
  performanceProfile.milkdropUpdateHz = performanceProfile.milkdropLowUpdateHz;

  if (isAppleMobile() || isSafari()) {
    performanceProfile.maxPixelRatio = 1.25;
    performanceProfile.adaptiveDpr = false;
    performanceProfile.smaa = true;
  }
}

export function shouldCompileBeforeRenderLoop() {
  return isSafari();
}

export function getStaticPixelRatio() {
  return Math.min(window.devicePixelRatio, performanceProfile.maxPixelRatio);
}

export function applyPerformanceProfileToPipeline(pipeline) {
  if (!pipeline?.perf) {
    return;
  }

  const { perf, aoPass } = pipeline;
  perf.setBloomEnabled(performanceProfile.bloom);
  perf.setBloomResolutionScale(performanceProfile.bloomResolutionScale);
  perf.setDofEnabled(performanceProfile.dof);
  perf.setLensflareEnabled(performanceProfile.lensflare);
  perf.setLensflareResolutionScale(performanceProfile.lensflareResolutionScale);
  perf.setLensflareBlurRadius(performanceProfile.lensflareBlurRadius);
  perf.setSmaaEnabled(performanceProfile.smaa);
  perf.setAoEnabled?.(performanceProfile.ao);
  perf.setAoResolutionScale?.(performanceProfile.aoResolutionScale);
  perf.setAoSamples?.(performanceProfile.aoSamples);

  if (aoPass) {
    aoPass.radius.value = performanceProfile.aoRadius;
    aoPass.scale.value = performanceProfile.aoScale;
    aoPass.thickness.value = performanceProfile.aoThickness;
    aoPass.distanceExponent.value = performanceProfile.aoDistanceExponent;
    aoPass.distanceFallOff.value = performanceProfile.aoDistanceFallOff;
  }
}
