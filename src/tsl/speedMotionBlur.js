import {Fn,vec2,vec4,float,smoothstep,uv as fullscreenUV} from 'three/tsl';

// Five current-frame taps: no history buffer, camera lag or extra blur target.
// Both the center and each tap reject the nearby cockpit so its edges stay crisp.
export function speedMotionBlur(scenePass,amount){
  const color=scenePass.getTextureNode('output'),viewZ=scenePass.getViewZNode();
  return Fn(()=>{
    const uv=color.uvNode||scenePass.getTextureNode('depth').uvNode;
    // Pass textures use the fullscreen quad UV when no custom UV is supplied.
    return blurAt(uv||fullscreenUV(),color,viewZ,amount);
  })();
}

function blurAt(uv,color,viewZ,amount){
  const center=color.sample(uv),depth=viewZ.negate().toVar(),mask=smoothstep(2,4,depth);
  const radial=uv.sub(vec2(.5,.56));
  // Translational flow is strongest on nearby scenery in the periphery. The
  // distant skyline and the road's vanishing point retain their fine detail.
  const peripheral=smoothstep(.07,.34,radial.mul(vec2(1.35,1)).length());
  const proximity=float(20).div(depth.max(4)).clamp(.04,1);
  const direction=radial.mul(amount).mul(.12).mul(mask).mul(peripheral).mul(proximity);
  const sum=center.rgb.toVar(),weight=float(1).toVar();
  for(const offset of [-.5,-.25,.25,.5]){
    const tapUV=uv.add(direction.mul(offset)).clamp(vec2(.001),vec2(.999));
    const tapDepth=viewZ.context({getUV:()=>tapUV}).negate();
    const distant=smoothstep(2,4,tapDepth);
    // Reject taps across a large depth break so a close pillar cannot drag the
    // background across its silhouette, or the dashboard into the windshield.
    const continuity=float(1).sub(smoothstep(.12,.45,tapDepth.sub(depth).abs().div(depth.max(4))));
    const tapWeight=distant.mul(continuity);
    sum.addAssign(color.sample(tapUV).rgb.mul(tapWeight));weight.addAssign(tapWeight);
  }
  return vec4(sum.div(weight),center.a);
}
