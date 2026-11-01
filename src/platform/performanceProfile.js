/**
 * Runtime performance toggles. Defaults favor optimized settings; flip individual
 * flags in dev via `window.__app.perf` to A/B test FPS impact.
 */
import {
  isAppleMobile,
  isMobileDevice,
  isMobileLayout,
  isSafari,
} from "./deviceLayout.js";

export const performanceProfile = {
  adaptiveDpr: true,
  maxPixelRatio: 1.5,
  standaloneXR: false,
  xrFramebufferScale: 1,
  xrFoveation: 0.5,
  xrTargetHz: 72,
  xrReflectionResolutionScale: 0.35,
  xrReflectionFrameSkip: 4,
  rearViewWidth: 256,
  rearViewHeight: 64,
  xrRearViewFrameSkip: 6,
  // The original cloud dome shares the beauty draw; mobile keeps the flat sky.
  cloudSky: true,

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
  // Three filled instanced fields rooted in pavement, sky and road shoulders.
  // Distance fade; reduced quality lowers tessellation and drops side sheets.
  visionArchitectureCount: 4,
  visionArchitectureDistance: 190,
  visionArchitectureLowDistance: 95,
  visionFieldHalfLength: 30,
  visionFieldColumns: 36,
  visionFieldRows: 24,
  visionFieldLowColumns: 20,
  visionFieldLowRows: 14,
  visionFieldOpacity: .28,
  // Existing skyline materials, folded aurora and canopy; no new passes.
  echoPulseLowDistance: 420,
  skylineReactionDistance: 1250,
  skylineReactionLowDistance: 800,
  skylineReactionUpdateHz: 20,
  skylineReactionLowUpdateHz: 10,
  skyRibbonDistance: 1400,
  skyRibbonLowDistance: 950,
  skyCanopyRadius: 850,
  // Two bounded samples in the existing canopy; no extra draw or sky pass.
  // Small/touch-primary devices below skip the artwork entirely.
  skyArtwork: true,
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
  performanceProfile.cloudSky = false;
  performanceProfile.motionBlurResolutionScale = 0.5;
  performanceProfile.billboardsEnabled = false;
  performanceProfile.ao = false;
  performanceProfile.dmtFineDetail = false;
  // A Windows desktop with a touch screen can enter this coarse budget too.
  // Keep the broad painted sky there; omit it for small/touch-primary devices.
  performanceProfile.skyArtwork = !isMobileLayout() && !isAppleMobile() &&
    !window.matchMedia?.('(pointer: coarse)').matches;
  performanceProfile.dmtSurfaceRelief = false;
  performanceProfile.lightMistCount = performanceProfile.lightMistLowCount;
  performanceProfile.unfoldingCityCount = 5;
  performanceProfile.visionArchitectureCount = 3;
  performanceProfile.visionArchitectureDistance = 100;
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
