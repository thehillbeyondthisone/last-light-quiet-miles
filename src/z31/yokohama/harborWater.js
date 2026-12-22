import {DoubleSide,MeshStandardNodeMaterial} from 'three/webgpu';
import {mix,positionLocal,positionView,sin,smoothstep,time,transformNormalToView,vec2,vec3} from 'three/tsl';

export function createHarborWater(){
  const material=new MeshStandardNodeMaterial({name:'Yokohama / bay water',side:DoubleSide,metalness:.15});
  const p=positionLocal.xz;
  const gust=sin(p.dot(vec2(.061,-.029)).add(time.mul(.14))).add(sin(p.dot(vec2(.027,.083))).mul(.65));
  const swell=sin(p.dot(vec2(.22,.61)).add(gust.mul(2.1)).add(time.mul(.85)));
  const chop=sin(p.dot(vec2(.91,-.35)).sub(time.mul(1.18)).add(swell.mul(.7)).add(gust));
  const near=smoothstep(100,280,positionView.length()).oneMinus();
  const ripple=sin(p.dot(vec2(.67,2.7)).add(chop.mul(1.6)).sub(time.mul(1.4))).mul(near);
  const waveNormal=vec3(chop.mul(.045).add(ripple.mul(.012)),1,swell.mul(.065).add(chop.mul(.018))).normalize();
  material.normalNode=transformNormalToView(waveNormal).normalize();

  // The cabin uses an indoor environment map. The harbor picks up the night
  // sky, with narrow bands of light on the windward faces of the waves.
  material.envNode=vec3(.008,.033,.060);
  const offshore=smoothstep(90,420,positionView.length()).oneMinus();
  const crest=smoothstep(.25,.94,swell.mul(.64).add(chop.mul(.36))).mul(offshore);
  const glimmer=smoothstep(.40,.94,ripple).mul(crest);
  material.colorNode=mix(vec3(.002,.018,.040),vec3(.009,.076,.103),crest);
  material.roughnessNode=mix(.41,.23,crest);
  material.emissiveNode=vec3(.002,.015,.028).add(vec3(.011,.045,.060).mul(crest)).add(vec3(.030,.073,.085).mul(glimmer));
  return {material,waveNormal};
}
