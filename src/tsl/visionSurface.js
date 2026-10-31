import {Fn,If,vec3,positionView,faceDirection,materialNormal,materialRoughness,materialMetalness,float,mix} from 'three/tsl';
import {visionRelief} from './visionPattern.js';

// Surface gradients differentiate the procedural route-space height directly.
// The texture-oriented bumpMap helper would resample the same UV-independent
// expression and produce no relief. No extra height samples or textures here.
const embossedNormal=Fn(([baseNormal,height,amount,detail,weight,strength])=>{
  const result=vec3(baseNormal).toVar();
  If(amount.greaterThan(.001).and(detail.greaterThan(.5)),()=>{
    const dx=positionView.dFdx().toVar(),dy=positionView.dFdy().toVar();
    const n=baseNormal.normalize().toVar();
    const r1=dy.cross(n).toVar(),r2=n.cross(dx).toVar();
    const determinant=dx.dot(r1).mul(faceDirection).toVar();
    const gradient=r1.mul(height.dFdx()).add(r2.mul(height.dFdy())).mul(determinant.sign());
    const perturbed=n.mul(determinant.abs().max(.000001)).sub(gradient.mul(strength)).normalize();
    result.assign(mix(baseNormal,perturbed,weight).normalize());
  });
  return result;
});

/** Preserve the authored PBR maps, rain normals and wet-ground roughness at
 * zero intensity. Finish is local and fades before the distant silhouette. */
export function applyVisionSurface(material,{point,clock,amount,detail,form,fade=float(1),reliefDetail=detail,scale=.32,strength=.12}){
  const surface=visionRelief(point,clock,{amount,detail,form,scale});
  const weight=amount.clamp(0,1).mul(form.w).mul(fade).mul(.8);
  const normal=material.normalNode||materialNormal;
  material.normalNode=embossedNormal(normal,surface.x,amount,reliefDetail,weight,float(strength));
  material.roughnessNode=mix(material.roughnessNode||materialRoughness,surface.y.clamp(.13,.78),weight);
  material.metalnessNode=mix(material.metalnessNode||materialMetalness,surface.z.clamp(0,.58),weight.mul(.65));
}
