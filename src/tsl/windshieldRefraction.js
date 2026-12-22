import {MeshBasicNodeMaterial, DoubleSide} from 'three/webgpu';
import {
  Fn, cameraFar, cameraNear, cameraViewport, mix, perspectiveDepthToViewZ,
  positionView, screenSize, screenUV, textureSize, vec2, vec3,
} from 'three/tsl';

// The source is the completed beauty/weather targets, never this material's
// render attachment. UVs remain within the current eye's part of the atlas.
export function createWindshieldRefractionMaterial({sceneColor,sceneDepth,rainColor,rainEnabled,normal,coverage,strength,roughness=null,lensShape=null,prism=null}){
  const eyeSize=cameraViewport.zw.div(screenSize);
  const eyeMin=vec2(cameraViewport.x.div(screenSize.x),cameraViewport.y.add(cameraViewport.w).div(screenSize.y).oneMinus());
  const inset=vec2(.5).div(vec2(textureSize(sceneColor)));
  const eyeMax=eyeMin.add(eyeSize).sub(inset);
  const clampEye=coord=>coord.clamp(eyeMin.add(inset),eyeMax);
  const waterDistance=positionView.z.negate();
  const distanceAt=coord=>perspectiveDepthToViewZ(sceneDepth.sample(coord).r,cameraNear,cameraFar).negate();
  const visible=distanceAt(screenUV).sub(waterDistance).smoothstep(.0005,.005);
  const sourceAt=coord=>{
    const base=sceneColor.sample(coord).rgb;
    if(!rainColor)return base;
    const rain=rainColor.sample(coord);
    return base.mul(rain.a.mul(rainEnabled).oneMinus()).add(rain.rgb.mul(rainEnabled));
  };
  const material=new MeshBasicNodeMaterial({transparent:true,depthWrite:false,depthTest:true,side:DoubleSide,fog:false,toneMapped:false});
  material.name='Windshield / current-scene water refraction';
  material.maskNode=coverage.mul(visible).greaterThan(.003);
  material.opacityNode=coverage.mul(visible);
  material.colorNode=Fn(()=>{
    // Flannan LensDroplets lens profile, adapted to the simulated bead mesh.
    // Local sphere normals describe the lens even as the camera/eye turns;
    // view normals still orient refraction into the current eye's scene.
    const radius2=lensShape?lensShape.xy.dot(lensShape.xy).clamp(0,1):null;
    const nz=lensShape?radius2.oneMinus().max(0).sqrt():null;
    const profile=lensShape?nz.mul(.5).oneMinus().mul(2.5):1;
    const direction=lensShape?vec2(-1,-1):vec2(-1,1);
    const offset=normal.xy.mul(direction).mul(strength).mul(profile).mul(eyeSize);
    const displaced=clampEye(screenUV.add(offset));
    // Do not pull foreground trim or a wiper blade into a droplet's lens.
    const safe=distanceAt(displaced).greaterThan(waterDistance.add(.002)).toFloat();
    const coord=mix(screenUV,displaced,safe);
    const background=sourceAt(coord).toVar();
    if(roughness||lensShape){
      // Thin redistributed film stretches a lamp into a soft, short smear.
      // Three local colour taps reuse the completed background; no blur pass.
      // Beads soften only their interior. Reuse three taps in the existing
      // reduced-resolution water pass, rather than adding a full-screen blur.
      const softness=lensShape?nz.mul(.65).add(.35):roughness;
      const baseSpread=(lensShape?vec2(.0012,.0012):vec2(.0017,.00065)).mul(eyeSize).mul(softness);
      const spread=prism?baseSpread.add(offset.mul(prism).mul(.42)):baseSpread;
      const lo=clampEye(coord.sub(spread)),hi=clampEye(coord.add(spread));
      const safeLo=mix(coord,lo,distanceAt(lo).greaterThan(waterDistance.add(.002)).toFloat());
      const safeHi=mix(coord,hi,distanceAt(hi).greaterThan(waterDistance.add(.002)).toFloat());
      // Disperse those same three rays. Only water can split a passing lamp,
      // and all samples stay in the correct eye and behind the glass.
      const near=sourceAt(safeLo).toVar(),far=sourceAt(safeHi).toVar();
      const blurred=background.mul(.5).add(near.add(far).mul(.25));
      const film=mix(background,blurred,softness.mul(.8));
      background.assign(prism?mix(film,vec3(far.r,background.g,near.b),prism):film);
    }
    if(lensShape){
      const edge=radius2.smoothstep(.45,1);
      const highlight=lensShape.xy.sub(vec2(-.3,.4)).length().div(.3).oneMinus().clamp(0,1).smoothstep(0,1).mul(.35);
      // Bright interior, absorbing rim, and a restrained scene-coloured glint.
      return background.mul(mix(1.04,.7,edge).add(highlight));
    }
    const rim=normal.z.abs().oneMinus().pow(4);
    return background.mul(.994).add(vec3(.012,.016,.021).mul(rim));
  })();
  return material;
}
