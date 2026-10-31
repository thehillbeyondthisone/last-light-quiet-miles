import * as THREE from 'three/webgpu';
import {uniform,positionWorld,normalWorld,materialEmissive,vec2,vec3,vec4,float,sin,smoothstep,mix,texture,fract,hue} from 'three/tsl';
import {visionPattern} from '../tsl/visionPattern.js';

const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,Number.isFinite(value)?value:0));
const isSkyline=mesh=>mesh.userData?.journeyChunk==='skyline'||/skyline/i.test(mesh.name);
const isWindow=(mesh,material)=>/^(warm|cold)$/.test(mesh.userData?.journeyMaterial||'')||/sodium amber|moon-white lamps|window/i.test(material.name);

/** Animate the authored skyline, including its existing sparse window batches.
 * Distance removes fine FFT detail before it removes light: the far city answers
 * with broad, slower, quieter color. The original meshes, reflections and shared
 * MilkDrop canvas do all the rendering; this adds no geometry or render passes. */
export function createSkylineReactions({road={},settings={values:{}},echoCity=null,milkdrop=null,profile={}}={}){
  const uniforms={
    route:uniform(new THREE.Matrix4()),clock:uniform(0),echoClock:uniform(0),musicGain:uniform(0),echoGain:uniform(0),milkdropGain:uniform(0),
    fastEnergy:uniform(0),slowEnergy:uniform(0),fastBass:uniform(0),slowBass:uniform(0),hue:uniform(0),
    reach:uniform(profile.skylineReactionDistance??1250),lead:uniform(1.2),duration:uniform(1),
  };
  const spectrumBytes=new Uint8Array(16*4);
  for(let i=0;i<16;i++)spectrumBytes[i*4+3]=255;
  const spectrumTexture=new THREE.DataTexture(spectrumBytes,16,1,THREE.RGBAFormat,THREE.UnsignedByteType);
  spectrumTexture.minFilter=spectrumTexture.magFilter=THREE.NearestFilter;
  spectrumTexture.generateMipmaps=false;spectrumTexture.needsUpdate=true;
  const route=uniforms.route.mul(vec4(positionWorld,1)).xyz;
  const distance=positionWorld.xz.length(),far=smoothstep(90,460,distance);
  const visibility=float(1).sub(smoothstep(uniforms.reach.mul(.68),uniforms.reach,distance));
  const attenuation=mix(float(.72),float(.13),smoothstep(65,720,distance)).mul(visibility);
  const energy=mix(uniforms.fastEnergy,uniforms.slowEnergy,far),bass=mix(uniforms.fastBass,uniforms.slowBass,far);
  const band=texture(spectrumTexture,vec2(fract(route.x.mul(.0017).add(route.z.mul(.0011))),.5)).r;
  const vertical=sin(route.y.mul(.095).add(route.x.mul(.003)).add(route.z.mul(.004)).sub(uniforms.clock.mul(.28))).mul(.5).add(.5);
  const music=energy.mul(.62).add(bass.mul(.24)).add(mix(band.mul(.32),vertical.mul(uniforms.slowEnergy).mul(.12),far)).mul(uniforms.musicGain);
  const echoes=echoCity?.pulse?.sample(route)??vec3(0);
  const palette=hue(mix(vec3(.12,.52,.58),vec3(.41,.22,.58),vertical),uniforms.hue);
  const milkColour=milkdrop?.texture?texture(milkdrop.texture,fract(vec2(route.x.mul(.0028).add(route.y.mul(.0008)),route.z.mul(.0023).add(route.y.mul(.004))))).rgb:vec3(0);
  const vision=echoCity?.vision??float(0),visionClock=echoCity?.visionClock??uniforms.clock;
  // At skyline distances only the broad nested cells survive; omit engraving.
  const dream=visionPattern(vec2(route.x.add(route.z.mul(.3)),route.y.add(route.z.mul(.35))),visionClock,
    {amount:vision,detail:float(0),scale:.055,form:echoCity?.visionForm}).mul(vision).mul(.4);
  const light=palette.mul(music).add(echoes.mul(uniforms.echoGain)).add(dream).add(milkColour.mul(uniforms.milkdropGain).mul(.55)).mul(attenuation);
  const facade=float(1).sub(smoothstep(.35,.7,normalWorld.y.abs()));
  const bindings=[],materials=[],replacements=new Map();
  let windowBatches=0;
  road.city?.traverse(mesh=>{
    if(!mesh.isMesh||!isSkyline(mesh))return;
    const original=mesh.material;
    const replace=source=>{
      if(!source?.isMeshStandardMaterial||source.transparent)return source;
      const window=isWindow(mesh,source),key=`${source.uuid}:${window}`;
      if(replacements.has(key))return replacements.get(key);
      const material=new THREE.MeshStandardNodeMaterial().copy(source);
      material.name=`${source.name} · distance-aware skyline`;
      const existing=source.emissiveNode||materialEmissive;
      // Keep the warm inhabited windows. Music gently lifts their brightness;
      // broad color stays faint on masonry and never recolors safety beacons.
      material.emissiveNode=existing.mul(float(1).add(music.mul(attenuation).mul(window?.65:0)))
        .add(light.mul(window?1.15:.14).mul(window?float(1):facade));
      replacements.set(key,material);materials.push(material);return material;
    };
    // Safety lights and rail steel retain their authored navigation colors.
    if(/^(red|steel|dark)$/.test(mesh.userData?.journeyMaterial||''))return;
    mesh.material=Array.isArray(original)?original.map(replace):replace(original);
    if(mesh.material!==original){bindings.push({mesh,original});if((Array.isArray(original)?original:[original]).some(material=>isWindow(mesh,material)))windowBatches++;}
  });
  let low=false,uploadClock=0,spectrumUploads=0,disposed=false,time=0;
  const silent={};
  function update(state={},delta=0,levels=silent){
    if(disposed)return;
    const dt=clamp(delta,0,.1),values=settings.values||{};
    time+=dt;
    const transport=state.ignition!==false&&!state.muted&&(state.volume??1)>0&&(state.source==='radio'||state.tape!==false);
    const gate=transport&&values.reactive!==false?clamp(levels.gate):0;
    const audible=gate>.001&&clamp(levels.energy)+clamp(levels.bass)+clamp(levels.mid)+clamp(levels.high)>.002;
    const enabled=values.reactiveBuildings!==false;
    const master=clamp(values.intensity??1.5,0,3)/1.5;
    uniforms.musicGain.value=enabled&&audible?gate*clamp(values.buildingIntensity??1.4,0,3)*master*(low?.7:1):0;
    uniforms.echoGain.value=echoCity?.timeline.enabled?clamp(values.echoBrightness??1,0,2)*(low?.65:1):0;
    uniforms.milkdropGain.value=milkdrop&&values.milkdrop!==false?clamp(milkdrop.uniforms?.gate.value)*clamp(milkdrop.uniforms?.gain.value,0,3)*(low?.6:1):0;
    const targetEnergy=audible?clamp(levels.energy):0,targetBass=audible?clamp(levels.bass):0;
    // Far towers follow the musical phrase, while nearby windows keep the kick.
    for(const [key,target,tau] of [['fastEnergy',targetEnergy,.16],['slowEnergy',targetEnergy,1.25],['fastBass',targetBass,.12],['slowBass',targetBass,.85]]){
      const current=uniforms[key].value;uniforms[key].value=current+(target-current)*(1-Math.exp(-dt/tau));
    }
    uniforms.hue.value=Number.isFinite(levels.hue)?levels.hue:0;
    uniforms.clock.value=time;uniforms.echoClock.value=echoCity?.timeline.time??time;
    uniforms.lead.value=clamp(values.echoLead??1.2,.2,2.5);uniforms.duration.value=clamp(values.echoDuration??1,.5,2);
    if(road.frame){road.frame.updateWorldMatrix(true,false);uniforms.route.value.copy(road.frame.matrixWorld).invert();}
    uploadClock+=dt;
    const interval=1/(low?(profile.skylineReactionLowUpdateHz??10):(profile.skylineReactionUpdateHz??20));
    if(uploadClock+1e-7>=interval){
      uploadClock=Math.max(0,uploadClock-interval*Math.floor((uploadClock+1e-7)/interval));let changed=false;
      for(let i=0;i<16;i++){const value=audible?Math.round(clamp(levels.spectrum?.[i])*255):0;if(spectrumBytes[i*4]!==value){spectrumBytes[i*4]=value;changed=true;}}
      if(changed){spectrumTexture.needsUpdate=true;spectrumUploads++;}
    }
  }
  function setQuality(value){low=!!value;uniforms.reach.value=low?(profile.skylineReactionLowDistance??800):(profile.skylineReactionDistance??1250);uploadClock=0;}
  return {uniforms,spectrumTexture,update,setQuality,
    diagnostics:()=>({meshes:bindings.length,materialCount:materials.length,windowBatches,extraDrawCalls:0,extraPasses:0,extraRenderTargets:0,low,
      active:uniforms.musicGain.value>0||uniforms.echoGain.value>0||uniforms.milkdropGain.value>0,
      musicGain:uniforms.musicGain.value,echoGain:uniforms.echoGain.value,milkdropGain:uniforms.milkdropGain.value,
      fastEnergy:uniforms.fastEnergy.value,slowEnergy:uniforms.slowEnergy.value,spectrumUploads,
      distanceRange:{near:90,far:uniforms.reach.value},distancePolicy:'near detail, distant broad slow glow',sharedMilkdrop:!!milkdrop?.texture,
      echoPhrases:echoCity?.timeline.events.filter(event=>event.strength>0).length||0}),
    dispose(){if(disposed)return;disposed=true;bindings.forEach(({mesh,original})=>{mesh.material=original;});materials.forEach(material=>material.dispose());spectrumTexture.dispose();},
  };
}
