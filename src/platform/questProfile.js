// Standalone Quest Browser runs on the headset GPU. A PC using Link keeps the
// desktop budgets. ?quest=1 enables the same profile for checks; ?quest=0 opts out.
export function isStandaloneQuest(userAgent='',search=''){
  const choice=new URLSearchParams(search).get('quest');
  return choice==='1'||(choice!=='0'&&/OculusBrowser|Quest\s+[23]|Meta Quest/i.test(userAgent));
}

export function applyQuestPerformanceDefaults(profile,{userAgent=globalThis.navigator?.userAgent??'',search=globalThis.location?.search??''}={}){
  if(!isStandaloneQuest(userAgent,search))return false;
  Object.assign(profile,{
    standaloneXR:true,adaptiveDpr:false,maxPixelRatio:1,
    xrFramebufferScale:.7,xrFoveation:1,xrTargetHz:72,
    xrReflectionResolutionScale:.25,xrReflectionFrameSkip:8,
    rearViewWidth:128,rearViewHeight:32,xrRearViewFrameSkip:12,
    cabinMemoryPrintScale:.5,cabinTextureScale:.5,cabinBreathingRelief:false,
    groundResolutionScale:.35,groundReflectionFrameSkip:6,
    driveRainCount:1200,rainLightCount:2,roadMistCount:16,
    windshieldBeadCount:192,windshieldBeadUpdateHz:15,
    windshieldResolutionScale:.4,windshieldTrailWidth:192,windshieldTrailHeight:80,
    wiperWaterSegments:48,wiperWaterBeads:6,
    bloomResolutionScale:.25,ao:false,dof:false,lensflare:false,smaa:false,
    cloudSky:false,carSurfaceRain:false,dmtFineDetail:false,dmtSurfaceRelief:false,skyArtwork:false,
    journeyDistance:220,journeyLifeDistance:220,roadDelineatorDistance:95,
    lightMistCount:5,lightMistDistance:95,unfoldingCityCount:5,unfoldingCityDistance:110,
    dmtAirFilamentCount:4,
    visionArchitectureCount:3,visionArchitectureDistance:100,
    milkdropWidth:192,milkdropHeight:108,milkdropUpdateHz:10,
    spectralRibbonAnchors:1,spectralRibbonTrails:3,spectralRibbonSegments:96,
    spectralRibbonUpdateHz:12,spectralRibbonLowUpdateHz:12,
  });
  return true;
}
