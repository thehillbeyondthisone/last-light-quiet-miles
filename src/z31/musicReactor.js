import * as THREE from 'three/webgpu';
import {uniform,float,positionWorld,materialEmissive,hue,exp,sin,smoothstep} from 'three/tsl';
import {createMusicDynamics} from './musicDynamics.js';

const TAU=Math.PI*2;

// Which city materials react, and how strongly (scaled by the matching setting).
function classify(material){
  const name=material.name||'';
  if(/truck|\boff\b|floor|ground|road|sky/i.test(name))return null;
  if(/billboard/i.test(name))return material.emissiveNode?'billboards':null;
  if(/window|room/i.test(name))return 'windows';
  const e=material.emissive?Math.max(material.emissive.r,material.emissive.g,material.emissive.b)*(material.emissiveIntensity??1):0;
  return e>.05||material.emissiveMap?'signs':null;
}

/** Music-driven city light: beat flashes, a ring of light that rolls out from the car on each
 * beat, bass glow and slow colour drift on the city's own emissive materials (so bloom and the
 * wet-street reflection follow), plus bloom, fog and exposure. Beats come from the song's
 * analysed beat grid when available, otherwise from live onsets of the head unit's bass. */
export function createMusicReactor({road={},settings,scene=null,pipeline=null,renderer=null}){
  // The long drive has more simultaneous lights than the original alley.
  // Keep musical contrast without washing the whole view white on a kick.
  const responseScale=road.isJourney?.55:1;
  const u={beatEnv:uniform(0),beatAge:uniform(10),accent:uniform(0),bass:uniform(0),mid:uniform(0),high:uniform(0),drop:uniform(0),hue:uniform(0),waveSpeed:uniform(55),
    flash:uniform(0),ring:uniform(0),bassGlow:uniform(0)};
  const gains={signs:uniform(1),windows:uniform(.45),billboards:uniform(.7)};
  // The car sits at the origin and the city moves around it, so world distance is distance from the car.
  const distance=positionWorld.xz.length(),offset=distance.sub(u.beatAge.mul(u.waveSpeed)).div(7);
  const ring=exp(offset.mul(offset).negate()).mul(exp(u.beatAge.mul(-1.1))).mul(u.accent);
  const local=float(1).sub(smoothstep(30,100,distance));
  const lift=sin(positionWorld.y.mul(.42).sub(u.beatAge.mul(3))).mul(.5).add(.5);
  const pulses={
    signs:u.bass.mul(u.bassGlow).add(u.beatEnv.mul(u.flash)).add(ring.mul(u.ring)).add(u.high.mul(u.flash).mul(.28)),
    windows:u.mid.mul(lift).mul(u.bassGlow).add(ring.mul(u.ring)).add(u.beatEnv.mul(u.flash).mul(.55)).add(u.drop.mul(u.flash)),
    billboards:u.mid.mul(u.bassGlow).mul(.3).add(u.beatEnv.mul(u.flash).mul(.3)).add(u.high.mul(u.flash).mul(.18)),
  };
  const counts={signs:0,windows:0,billboards:0},handled=new Map();
  function wrap(source){
    if(handled.has(source))return handled.get(source);
    const category=source?classify(source):null;let material=source;
    if(category&&(source.isNodeMaterial||source.isMeshStandardMaterial)){
      const gain=float(1).add(pulses[category].mul(gains[category]).mul(local)).min(category==='billboards'?2.2:6.5);
      if(source.isNodeMaterial){
        // Already a node material (Echo City facades, video billboards): wrap its emissive.
        const previous=source.emissiveNode??materialEmissive;
        source.emissiveNode=(category==='billboards'?previous:hue(previous,u.hue)).mul(gain);source.needsUpdate=true;
      }else{
        material=new (source.isMeshPhysicalMaterial?THREE.MeshPhysicalNodeMaterial:THREE.MeshStandardNodeMaterial)().copy(source);
        material.name=`${source.name} · Music`;material.emissiveNode=hue(materialEmissive,u.hue).mul(gain);
      }
      counts[category]++;
    }
    handled.set(source,material);return material;
  }
  for(const root of [road.city,road.billboards])root?.traverse(mesh=>{
    if(!mesh.isMesh)return;
    mesh.material=Array.isArray(mesh.material)?mesh.material.map(wrap):wrap(mesh.material);
  });

  const fogBase=scene?.fog?.color.clone()||null,fogNeon=new THREE.Color(),hsl={h:0,s:0,l:0};
  new THREE.Color(0xff2a8a).getHSL(hsl);
  const dynamics=createMusicDynamics(),out=dynamics.levels;

  function update(dt,{frame={},bands={},active=false,sourceKey=null}={}){
    const s=settings.values;dynamics.update(dt,{frame,bands,active,settings:s,sourceKey});
    // Channel envelopes already include the gate; gains are settings only.
    u.beatEnv.value=out.beat;u.beatAge.value=out.beatAge;u.accent.value=out.accent;
    u.bass.value=out.bass;u.mid.value=out.mid;u.high.value=out.high;u.drop.value=out.drop;
    u.hue.value=out.hue*Math.min(1,Math.max(0,s.intensity));u.waveSpeed.value=s.waveSpeed;
    u.flash.value=s.beatFlash*s.intensity*responseScale;u.ring.value=s.beatWave*s.intensity*responseScale;u.bassGlow.value=s.bassGlow*s.intensity*responseScale;
    gains.signs.value=s.signs;gains.windows.value=s.windows;gains.billboards.value=s.billboards;
    return out;
  }
  // Post, fog and exposure. fade (0..1) comes from the endless-alley cut.
  function apply({fade=1,mix=null}={}){
    const s=settings.values,beat=out.beat,bass=out.bass;
    if(mix){
      // Change the hue of physical signs and their reflections. The stereo
      // analysis is upstream so these washes cannot feed themselves.
      u.hue.value+=mix.lsd*(Math.sin(mix.clock*.32)*1.45+.55*Math.sin(mix.clock*.79))+
        mix.mushrooms*.25*Math.sin(mix.clock*.44)+mix.afterglow*.14;
    }
    if(pipeline){
      pipeline.bloomPass.strength.value=s.bloomStrength*(1+Math.min(2.2,(beat*.8+bass*.16+out.high*.12+out.drop*.9)*s.bloomPulse*s.intensity*responseScale));
      pipeline.bloomPass.radius.value=s.bloomRadius;
      pipeline.look.uniforms.vignetteIntensity.value=s.vignette;
    }
    if(renderer)renderer.toneMappingExposure=s.exposure*(1+(beat*.65+out.drop*.35)*Math.min(.16,s.exposureKick*s.intensity*responseScale))*fade;
    if(fogBase&&scene.fog){
      fogNeon.setHSL((hsl.h+out.hue/TAU)%1,hsl.s,hsl.l);
      scene.fog.color.copy(fogBase).add(fogNeon.multiplyScalar(s.fogGlow*s.intensity*(bass*.035+beat*.055+out.drop*.035)));
    }
  }
  // Multiplier for the passing cabin neon lamps.
  const cabinBoost=()=>1+Math.min(3,(out.beat+out.bass*.35+out.drop*.7)*settings.values.cabinPulse*settings.values.intensity*responseScale);
  return{update,apply,cabinBoost,levels:out,uniforms:u,
    diagnostics:()=>({source:out.source,spectrumSource:out.spectrumSource,gate:+out.gate.toFixed(3),beats:out.beats,liveBpm:Math.round(out.liveBpm),bass:+out.bass.toFixed(3),mid:+out.mid.toFixed(3),high:+out.high.toFixed(3),energy:+out.energy.toFixed(3),drop:+out.drop.toFixed(3),beat:+out.beat.toFixed(3),hue:+out.hue.toFixed(3),waveSpeed:u.waveSpeed.value,spectrum:Array.from(out.spectrum,v=>+v.toFixed(3)),peaks:Array.from(out.peaks,v=>+v.toFixed(3)),materials:{...counts}})};
}
