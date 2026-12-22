import * as THREE from 'three/webgpu';
import {cos,materialReference,sin,texture,uniform,uv,vec2} from 'three/tsl';

// One clock per car, including decks installed after startup. Bend the readout
// inside its bezel, leaving the live canvas, dimmer and picking geometry intact.
export function createCabinDisplays(){
  const clock=uniform(0),warp=uniform(0);
  const reduced=!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const p=uv();
  const edge=p.mul(p.oneMinus()).mul(4);
  const roll=p.x.mul(7.2).sub(clock.mul(1.55));
  const curl=p.y.mul(4.6).add(clock.mul(1.1));
  const wave=vec2(cos(curl.add(sin(roll).mul(.5))).mul(.012),
    sin(roll.add(sin(curl).mul(.7))).mul(.038));
  const screenUV=p.add(wave.mul(edge.x).mul(edge.y).mul(warp).mul(reduced?.2:1));
  return {clock,warp,reduced,screenUV};
}

export function cabinScreen(map,displays,options={}){
  const params={map,toneMapped:false,...options};
  if(!displays)return new THREE.MeshBasicMaterial(params);
  const material=new THREE.MeshBasicNodeMaterial(params);
  material.colorNode=texture(map,displays.screenUV).rgb.mul(materialReference('color','color'));
  return material;
}
