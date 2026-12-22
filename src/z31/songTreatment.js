import {DataTexture,LinearFilter,LinearMipmapLinearFilter,MeshStandardNodeMaterial,RepeatWrapping,RGBAFormat} from 'three/webgpu';
import {materialColor,mix as mixNode,positionLocal,texture,uniform,vec2,vec3} from 'three/tsl';

const clamp=value=>Math.max(0,Math.min(1,Number.isFinite(value)?value:0));
const mix=(a,b,t)=>a+(b-a)*t;

// The GLB exports these end walls as flat color: Blender's procedural plaster
// bump does not survive glTF. One shared, original tile supplies rain stains and
// uneven repair patches instead of adding a screen-sized blank wall of light.
function plasterWeathering(){
  const size=128,bytes=new Uint8Array(size*size*4),tau=Math.PI*2;
  let seed=1931;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size*tau,v=y/size*tau;
    const stains=(.5+.5*Math.sin(u*5+.7*Math.sin(u*2)))**6*(.5+.5*Math.cos(v+.8*Math.sin(u)));
    const patches=Math.sin(u*2+Math.sin(v))*.07+Math.cos(v*3-u)*.05;
    const value=Math.round(255*Math.max(.35,Math.min(1,.88-stains*.34+patches+(random()-.5)*.08)));
    bytes.set([value,value,value,255],(y*size+x)*4);
  }
  const map=new DataTexture(bytes,size,size,RGBAFormat);map.name='NSANE / weathered industrial plaster';
  map.wrapS=map.wrapT=RepeatWrapping;map.magFilter=LinearFilter;map.minFilter=LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;return map;
}

/** A treatment for the NSANE drive, applied over the existing light/material graph.
 * Restore the last frame before its owners update, then apply after musicReactor.
 * This matters for lights eased by cinematicDrive and pools refreshed at 10 Hz:
 * multiplying their previous output repeatedly would eventually make them black.
 */
export function createSongTreatment({scene,road,cockpit,atmosphere,pipeline,renderer}){
  const patches=[];
  function property(object,key){
    const patch={object,key,base:0,written:0,applied:false};patches.push(patch);
    return value=>{
      patch.base=object[key];patch.written=value;patch.applied=true;object[key]=value;
    };
  }
  function scalar(object,key){
    const write=property(object,key);
    return multiplier=>write(object[key]*multiplier);
  }
  function color(object){
    const r=property(object,'r'),g=property(object,'g'),b=property(object,'b');
    return (red,green,blue)=>{r(object.r*red);g(object.g*green);b(object.b*blue);};
  }
  function beforeFrame(){
    for(const patch of patches){
      // A setting or another owner can change a value between frames. Preserve
      // that value instead of undoing the outside edit with our saved copy.
      if(patch.applied&&patch.object[patch.key]===patch.written)patch.object[patch.key]=patch.base;
      patch.applied=false;
    }
    if(rainOpacity!==null&&atmosphere.rain.params.opacity===rainOpacity){atmosphere.rain.setOpacity(rainBase);}
    rainOpacity=null;
  }

  const lights=[];
  scene.traverse(light=>{
    if(!light.isLight)return;
    let kind=null;
    if(light.isHemisphereLight)kind='ambient';
    else if(light.isDirectionalLight)kind='moon';
    else if(/East Port \/ nearby sign wash/.test(light.name))kind='sign';
    else if(/Journey \/ nearby road light/.test(light.name))kind='road';
    // Headlights and the instruments' fill remain under their physical switches.
    if(kind)lights.push({kind,gain:scalar(light,'intensity')});
  });
  const environment=scalar(scene,'environmentIntensity');
  const facade=[],plasterGate=uniform(0),plasterSources=new Map();
  let plasterMap=null,plasterMaterials=0;
  const handled=new Set();
  road.city?.traverse(object=>{
    if(!object.isMesh)return;
    const prepare=source=>{
      if(!/^EP_WeatheredPlaster\b/.test(source?.name||''))return source;
      if(plasterSources.has(source))return plasterSources.get(source);
      const material=source.isNodeMaterial?source:new MeshStandardNodeMaterial().copy(source);
      plasterMap??=plasterWeathering();
      const coords=vec2(positionLocal.x.add(positionLocal.z).mul(.16),positionLocal.y.mul(.23));
      const weathering=texture(plasterMap,coords).rgb.mul(vec3(.40,.46,.50));
      material.colorNode=(material.colorNode||materialColor).mul(mixNode(vec3(1),weathering,plasterGate));
      material.needsUpdate=true;plasterMaterials++;plasterSources.set(source,material);return material;
    };
    object.material=Array.isArray(object.material)?object.material.map(prepare):prepare(object.material);
    for(const material of Array.isArray(object.material)?object.material:[object.material]){
      if(!material||handled.has(material))continue;handled.add(material);
      if(material.emissive&&material.emissiveIntensity>0){
        const name=material.name||'';
        const gain=/VioletNeon|CoralNeon|MintNeon|mint neon/i.test(name)?.34:
          /WarmWindow|CoolWindow/i.test(name)?.60:/IvoryLettering/i.test(name)?.58:
          /Sodium amber|AmberNeon/i.test(name)?.86:/Moon-white lamps/i.test(name)?.82:1;
        if(gain!==1)facade.push({gain,apply:scalar(material,'emissiveIntensity')});
      }
    }
  });
  const plasterAmount=property(plasterGate,'value');
  // The authored sky uses colorNode, so material.color alone cannot dim it.
  // One uniform multiplies its existing graph; no render target or noise pass.
  const sky=road.sky?.mesh?.material,skyGain=uniform(1);
  if(sky?.isNodeMaterial&&sky.colorNode){sky.colorNode=sky.colorNode.mul(skyGain);sky.needsUpdate=true;}
  const skyBrightness=property(skyGain,'value');
  const reflection=[atmosphere?.ground,atmosphere?.rightGround].filter(Boolean).map(ground=>({
    gain:scalar(ground.uniforms.reflectionStrength,'value'),
    warp:scalar(ground.uniforms.normalWarp,'value'),
    ripple:scalar(ground.uniforms.rippleStrength,'value'),
  }));
  const exposure=renderer?scalar(renderer,'toneMappingExposure'):null;
  const bloom=pipeline?.bloomPass?scalar(pipeline.bloomPass.strength,'value'):null;
  const fog=pipeline?.look?.uniforms;
  const fogNear=fog?.fogNear?property(fog.fogNear,'value'):null;
  const fogFar=fog?.fogFar?property(fog.fogFar,'value'):null;
  const fogAmount=fog?.fogAmount?scalar(fog.fogAmount,'value'):null;
  const fogTint=scene.fog?.color?color(scene.fog.color):null;
  let rainOpacity=null,rainBase=null,active=false,drive=0,energy=0,phase='off';

  function update(state,dt){
    // Also makes an isolated update/off safe for test tools and a caller which
    // suspends rendering. Normal rendering calls beforeFrame before all owners.
    if(patches.some(patch=>patch.applied)||rainOpacity!==null)beforeFrame();
    const treatment=state.songDrive;
    active=!!(treatment?.active&&treatment.profile==='nsane-redux');
    if(!active){phase='off';return;}
    drive=clamp(treatment.drive);energy=clamp(treatment.energy);phase=treatment.phase||'intro';
    // Energy opens the view over several seconds in the director. It never
    // changes the eye pose or adds an exposure flash on every kick drum.
    const {tunnel=0,exit=0,bay=0,runout=0}=state.nightMix||{};
    for(const light of lights){
      const gain=light.kind==='moon'?.32:light.kind==='ambient'?.58:
        light.kind==='sign'?mix(.67,.79,drive):mix(.88,1,drive);
      const arrival=light.kind==='sign'?1+runout*.32:
        light.kind==='road'?1+tunnel*.27+exit*.15:1+bay*.28-runout*.16;
      light.gain(gain*arrival);
    }
    environment(.78);
    plasterAmount(1);
    facade.forEach(material=>material.apply(material.gain));
    skyBrightness(mix(.34,.43,drive));
    for(const ground of reflection){ground.gain(mix(.64,.76,drive));ground.warp(1.25);ground.ripple(.7);}
    // Preserve the user's chosen exposure and bloom level; lower broad veiling
    // brightness while lamps and the car's instruments retain their contrast.
    exposure?.(.96);bloom?.(.68);
    if(road.isJourney){fogNear?.(mix(75,125,drive)+exit*47);fogFar?.(mix(560,920,drive)+bay*120);}
    fogAmount?.(.82+runout*.22);fogTint?.(.70+tunnel*.32+runout*.19,.78+bay*.13,.82+bay*.35+exit*.18);
    if(atmosphere?.rain){
      rainBase=atmosphere.rain.params.opacity;rainOpacity=rainBase*(.56+runout*.28);
      atmosphere.rain.setOpacity(rainOpacity);
    }
  }
  return{beforeFrame,update,diagnostics:()=>({active,profile:active?'nsane-redux':null,phase,drive,energy,
    palette:'steel / sodium amber',lightCount:lights.length,facadeMaterials:facade.length,plasterMaterials,
    rainOpacity,passes:0,trackedCameraMotion:false})};
}
