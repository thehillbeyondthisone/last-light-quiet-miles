import {MeshBasicNodeMaterial, DoubleSide} from 'three/webgpu';
import {
  Fn, cameraFar, cameraNear, cameraViewport, mix, perspectiveDepthToViewZ,
  positionView, screenSize, screenUV, textureSize, vec2, vec3,
} from 'three/tsl';

// The source is the completed beauty/weather targets, never this material's
// render attachment. UVs remain within the current eye's part of the atlas.
export function createWindshieldRefractionMaterial({sceneColor,sceneDepth,rainColor,rainEnabled,normal,coverage,strength,roughness=null}){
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
    const offset=normal.xy.mul(vec2(-1,1)).mul(strength).mul(eyeSize);
    const displaced=clampEye(screenUV.add(offset));
    // Do not pull foreground trim or a wiper blade into a droplet's lens.
    const safe=distanceAt(displaced).greaterThan(waterDistance.add(.002)).toFloat();
    const coord=mix(screenUV,displaced,safe);
    const background=sourceAt(coord).toVar();
    if(roughness){
      // Thin redistributed film stretches a lamp into a soft, short smear.
      // Three local colour taps reuse the completed background; no blur pass.
      const spread=vec2(.0017,.00065).mul(eyeSize).mul(roughness);
      const lo=clampEye(coord.sub(spread)),hi=clampEye(coord.add(spread));
      const safeLo=mix(coord,lo,distanceAt(lo).greaterThan(waterDistance.add(.002)).toFloat());
      const safeHi=mix(coord,hi,distanceAt(hi).greaterThan(waterDistance.add(.002)).toFloat());
      const blurred=background.mul(.5).add(sourceAt(safeLo).add(sourceAt(safeHi)).mul(.25));
      background.assign(mix(background,blurred,roughness.mul(.8)));
    }
    const rim=normal.z.abs().oneMinus().pow(4);
    return background.mul(.994).add(vec3(.012,.016,.021).mul(rim));
  })();
  return material;
}
