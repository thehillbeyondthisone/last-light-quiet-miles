import {RenderPipeline} from 'three/webgpu';
import {pass,uniform} from 'three/tsl';
import {speedMotionBlur} from '../tsl/speedMotionBlur.js';

export function motionBlurAmount(speed,strength,enabled=true,xr=false){
  if(!enabled||xr||!Number.isFinite(speed))return 0;
  const t=Math.min(1,Math.max(0,(Math.abs(speed)-12)/88));
  return t*t*(3-2*t)*Math.min(1,Math.max(0,Number.isFinite(strength)?strength:0));
}

// Scenes without the city post stack create their reduced-resolution pass only
// on first use. With an existing stack, the same taps reuse its beauty/depth.
export function createDriveMotionBlur({renderer,scene,camera,pipeline,settings,profile}){
  let fallback=null,scenePass=null,enabled=false,amount=uniform(0),low=false;
  function update(state){
    enabled=(settings.values.motionBlur??profile.motionBlur)===true&&!renderer.xr.isPresenting;
    amount.value=motionBlurAmount(state.speed,settings.values.motionBlurStrength,enabled);
    pipeline?.motionBlur?.set(enabled,amount.value);
    if(enabled&&!pipeline&&!fallback){
      scenePass=pass(scene,camera);scenePass.setResolutionScale(low?.5:profile.motionBlurResolutionScale??.75);
      fallback=new RenderPipeline(renderer);fallback.outputNode=speedMotionBlur(scenePass,amount);
    }
  }
  return {update,
    render(){if(!fallback||!enabled||amount.value<=0)return false;fallback.render();return true;},
    setQuality(value){low=!!value;scenePass?.setResolutionScale(low?.5:profile.motionBlurResolutionScale??.75);},
    diagnostics:()=>({enabled,amount:amount.value,requested:settings.values.motionBlur===true,disabledInVR:true,
      samples:enabled?5:0,extraTargets:enabled&&!pipeline?1:0,resolutionScale:pipeline?1:low?.5:profile.motionBlurResolutionScale??.75}),
  };
}
