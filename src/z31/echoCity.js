import * as THREE from 'three/webgpu';
import {Fn,uniform,positionWorld,normalWorld,materialEmissive,vec2,vec3,float,sin,smoothstep,mix,texture,fract,hue} from 'three/tsl';
import {createEchoTimeline,projectEchoCue,echoOptions} from './echoTimeline.js';
import {performanceProfile} from '../platform/performanceProfile.js';
import {createEchoPulse} from './echoPulse.js';
import {visionPattern,visionPavement} from '../tsl/visionPattern.js';
import {applyVisionSurface} from '../tsl/visionSurface.js';
import {createDmtJourney} from './dmtJourney.js';

/** Temporal facade light, rendered through the existing per-eye wet-ground pass.
 * No new geometry, targets, lights, collision surfaces or camera offsets.
 */
export function createEchoCity({road,settings={values:{}}}) {
  const options=()=>echoOptions(settings.values);
  const timeline=createEchoTimeline({projectPose:projectEchoCue,getOptions:options}),clock=uniform(0),gain=uniform(0);
  const tuning={radius:uniform(performanceProfile.echoCityRadius),hue:uniform(0)};
  const music={bass:uniform(0),mid:uniform(0),high:uniform(0),energy:uniform(0),drop:uniform(0),hue:uniform(0),gain:uniform(0),distance:uniform(performanceProfile.echoCityRadius*2)};
  const silentLevels={gate:0};
  const spectrumBytes=new Uint8Array(16*4);
  for(let i=0;i<16;i++)spectrumBytes[i*4+3]=255;
  const spectrumTexture=new THREE.DataTexture(spectrumBytes,16,1,THREE.RGBAFormat,THREE.UnsignedByteType);
  spectrumTexture.minFilter=spectrumTexture.magFilter=THREE.NearestFilter;spectrumTexture.generateMipmaps=false;spectrumTexture.needsUpdate=true;
  const pulse=createEchoPulse({road,timeline}),visionJourney=createDmtJourney({settings}),visionReach=uniform(180);
  const {amount:vision,clock:visionClock,form:visionForm}=visionJourney.uniforms;
  const visionDetail=uniform(performanceProfile.dmtFineDetail?1:0);
  const visionReliefDetail=uniform(performanceProfile.dmtSurfaceRelief?1:0);
  const visionReliefReach=uniform(performanceProfile.dmtReliefDistance??65);
  const visionFade=float(1).sub(smoothstep(visionReach.mul(.65),visionReach,positionWorld.length()));
  const reliefFade=float(1).sub(smoothstep(visionReliefReach.mul(.5),visionReliefReach,positionWorld.length()));
  const replacements=new Map(),bindings=[];
  let low=false,reflectionDepth=0,reflectionSamples=0,uploadClock=0,spectrumUploads=0,wasAudible=false;
  const clamp=(value,max=1)=>Math.min(max,Math.max(0,Number.isFinite(value)?value:0));
  const ripple=Fn(()=>{
    const route=pulse.routePosition.xz;
    const sum=vec3(0).toVar();
    // Real spectral columns keep the nearer shopfronts alive between phrases.
    // Bass spreads a broad wash, mids move vertical ribbons, and treble sharpens
    // the fine threads. Route coordinates register that pattern to the masonry.
    const spectral=texture(spectrumTexture,vec2(fract(route.y.mul(.035).add(route.x.mul(.012))),.5)).r;
    const ribbons=sin(positionWorld.y.mul(1.7).add(route.y.mul(.19)).sub(clock.mul(music.mid.mul(1.6).add(.35)))).mul(.5).add(.5).pow(5);
    const threads=sin(route.y.mul(2.8).add(positionWorld.y.mul(5.5)).add(clock.mul(1.4))).mul(.5).add(.5).pow(12);
    const reach=float(1).sub(smoothstep(music.distance.mul(.55),music.distance,positionWorld.xz.length()));
    const forward=float(1).sub(smoothstep(1,8,positionWorld.z));
    const spectrumHeight=smoothstep(.35,1.2,positionWorld.y).mul(float(1).sub(smoothstep(spectral.mul(13).add(3),spectral.mul(13).add(6),positionWorld.y)));
    const spectralStrength=music.bass.mul(.42).add(spectral.mul(.9)).add(ribbons.mul(music.mid).mul(1.4)).add(threads.mul(music.high).mul(2)).add(music.drop.mul(.35));
    const spectralColor=hue(mix(vec3(.025,.8,.67),vec3(.48,.09,1),spectral),music.hue);
    sum.addAssign(spectralColor.mul(spectralStrength).mul(music.gain).mul(spectrumHeight).mul(reach).mul(forward));
    // Facade surfaces only; shared concrete materials also cover horizontal ledges.
    const facade=float(1).sub(smoothstep(.35,.7,normalWorld.y.abs()));
    const height=smoothstep(.35,1.2,positionWorld.y).mul(float(1).sub(smoothstep(22,30,positionWorld.y)));
    return hue(sum,tuning.hue).mul(facade).mul(height).mul(gain).min(vec3(2.8));
  })();
  const wave=pulse.sample().mul(1.3);
  // One oblique route projection remains continuous across sharp corners,
  // ledges and separate meshes. Choosing x/z from each face normal made the
  // pattern jump abruptly at 90-degree building edges.
  const route=pulse.routePosition;
  const surfaceUV=vec2(route.x.add(route.z),route.y.add(route.x.sub(route.z).mul(.18)));
  const pattern=visionPattern(surfaceUV,visionClock,{amount:vision,detail:visionDetail,form:visionForm});
  const surfaceLight=hue(wave,tuning.hue).add(pattern.mul(vision).mul(visionFade).mul(.6));
  road.city?.traverse(mesh=>{
    if(!mesh.isMesh) return;
    const original=mesh.material;
    const replace=source=>{
      if(!source?.isMeshStandardMaterial || source.transparent || /^(red|steel)$/.test(mesh.userData?.journeyMaterial||'')) return source;
      // Distant skyline receives the same field in its existing material wrapper.
      if(mesh.userData?.journeyChunk==='skyline'||/skyline/i.test(mesh.name))return source;
      if(replacements.has(source)) return replacements.get(source);
      const material=new THREE.MeshStandardNodeMaterial().copy(source);
      material.name=`${source.name} · Echo City`;
      const facade=source.userData?.echoFacade||/window|room|Concrete|Black Painted Plaster/i.test(source.name);
      material.emissiveNode=(source.emissiveNode||materialEmissive).add(surfaceLight.mul(/window|room/i.test(source.name)?1.3:.5)).add(facade?ripple:vec3(0));
      applyVisionSurface(material,{point:surfaceUV,clock:visionClock,amount:vision,detail:visionDetail,form:visionForm,
        fade:reliefFade,reliefDetail:visionReliefDetail});
      replacements.set(source,material);return material;
    };
    mesh.material=Array.isArray(original)?original.map(replace):replace(original);
    if(mesh.material!==original) bindings.push({mesh,original});
  });
  function update(state,dt,frame={},paused=false,levels=null) {
    const values=settings.values||{},master=clamp(values.intensity??1.5,3)/1.5;
    const config=options();
    tuning.radius.value=config.radius;tuning.hue.value=clamp(values.echoHue??0);
    music.distance.value=performanceProfile.echoCityRadius*(low?1.35:2);
    const liveGain=clamp(values.echoIntensity??.3,1.5)*master;
    // Traveling music pulses have their own intensity; window weave brightness
    // must not suppress them. Both still follow the master music intensity.
    const pulseLevels=master<=0?silentLevels:levels;
    const audibleLevels=levels&&liveGain<=0?silentLevels:levels;
    timeline.update(dt,state,frame,paused,pulseLevels);
    pulse.update(config,timeline.enabled&&clamp(values.echoBrightness??1,2)>0,state);
    if(low)pulse.uniforms.reach.value=Math.min(config.radius,performanceProfile.echoPulseLowDistance);
    pulse.uniforms.gain.value*=clamp(values.echoBrightness??1,2)*(low?.7:1);
    visionJourney.update(dt,paused);
    visionReach.value=low?90:180;
    visionReliefReach.value=low?(performanceProfile.dmtLowReliefDistance??24):(performanceProfile.dmtReliefDistance??65);
    clock.value=timeline.time;
    gain.value=timeline.enabled?(low?.8:1.6)*clamp(values.echoBrightness??1,2)*(road.isJourney?.65:1):0;
    if(!paused){
      const audible=timeline.enabled&&audibleLevels&&audibleLevels.gate>.001;
      music.gain.value=liveGain;
      for(const key of ['bass','mid','high','energy','drop'])music[key].value=audible?clamp(audibleLevels[key]):0;
      music.hue.value=audible&&Number.isFinite(audibleLevels.hue)?audibleLevels.hue:0;
      uploadClock+=clamp(dt,.1);
      const interval=1/(low?15:30);
      if(uploadClock>=interval||wasAudible&&!audible){
        uploadClock%=interval;
        let changed=false;
        for(let i=0;i<16;i++){
          const next=audible?Math.round(clamp(audibleLevels.spectrum?.[i])*255):0;
          if(spectrumBytes[i*4]!==next){spectrumBytes[i*4]=next;changed=true;}
        }
        if(changed){spectrumTexture.needsUpdate=true;spectrumUploads++;}
      }
      wasAudible=!!audible;
    }

  }
  function beginReflection() { reflectionDepth++;pulse.uniforms.delay.value=-options().lead;reflectionSamples++; }
  function endReflection() { reflectionDepth=Math.max(0,reflectionDepth-1);if(!reflectionDepth)pulse.uniforms.delay.value=0; }
  function trigger(state={},strength=1) {
    // The wave remains at this route position as the car drives away.
    return timeline.trigger(state,strength);
  }
  function bindGround(material){
    const tiles=visionPavement(pulse.routePosition.xz,visionClock,vision,visionForm);
    const weight=vision.clamp().mul(visionFade).mul(visionForm.w);
    // Preserve the wet-road capture at zero; during vision, reduce its wash so
    // the broad inlaid triangles remain legible beneath the reflected sky.
    material.emissiveNode=(material.emissiveNode||materialEmissive).mul(float(1).sub(weight.mul(.88)))
      .add(hue(pulse.sample(),tuning.hue).mul(.85))
      .add(tiles.rgb.mul(vision).mul(visionFade).mul(.55));
    applyVisionSurface(material,{point:pulse.routePosition.xz,clock:visionClock,amount:vision,detail:visionDetail,form:visionForm,
      fade:reliefFade,reliefDetail:visionReliefDetail,strength:.18,
      surface:vec3(tiles.w,.42,.14),pigment:tiles.rgb.mul(1.5).add(.015)});
    material.needsUpdate=true;
  }
  return {timeline,pulse,vision,visionClock,visionForm,visionJourney,visionDetail,bindGround,update,beginReflection,endReflection,setEnabled:timeline.setEnabled,trigger,
    setQuality:value=>{low=!!value;music.distance.value=performanceProfile.echoCityRadius*(low?1.35:2);visionDetail.value=!low&&performanceProfile.dmtFineDetail?1:0;
      visionReliefDetail.value=!low&&performanceProfile.dmtSurfaceRelief?1:0;},
    diagnostics:()=>({...timeline.diagnostics(),materialCount:replacements.size,extraDrawCalls:0,extraRenderTargets:0,
      reflectionSamples,reading:reflectionDepth?'reflection':'facade',low,stereo:'existing per-eye planar targets',
      musicReactive:music.energy.value>.001,musicBands:{bass:music.bass.value,mid:music.mid.value,high:music.high.value},spectrumUploads,liveGain:music.gain.value,liveDistance:music.distance.value,
      brightness:gain.value,hue:tuning.hue.value,radius:tuning.radius.value,cueOrigin:'car at emission',sphericalWave:true,dmtAmount:vision.value,dmtFineDetail:visionDetail.value>0,
      dmtJourney:visionJourney.diagnostics(),dmtSurfaceRelief:visionReliefDetail.value>0,dmtReliefDistance:visionReliefReach.value}),
    dispose(){for(const {mesh,original} of bindings)mesh.material=original;for(const material of replacements.values())material.dispose();replacements.clear();spectrumTexture.dispose();}
  };
}
