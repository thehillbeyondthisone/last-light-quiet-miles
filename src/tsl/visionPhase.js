import * as THREE from 'three/webgpu';
import {Fn,If,attribute,positionLocal,positionWorld,normalWorld,vec2,vec3,vec4,float,sin,cos,mix,smoothstep,texture,uv,fract,fwidth,varying} from 'three/tsl';

// Object-space interference dissolves adjacent fragments together. Every eye
// and reflection sees the same field; no screen noise, discard or extra pass.
export function visionPhase(point,clock,seed=float(0)){
  const t=clock.mul(.19).add(seed);
  const field=sin(point.x.mul(3.7).add(sin(point.z.mul(2.8).add(t))))
    .add(cos(point.y.mul(4.1).sub(t.mul(.73))))
    .add(sin(point.z.mul(3.2).add(point.y.mul(2)).add(t.mul(.6)))).div(6).add(.5);
  const threshold=sin(t.mul(.63)).mul(.34).add(.5);
  return smoothstep(threshold.sub(.08),threshold.add(.22),field);
}

export function visionPassageClearance(point){
  // The route moves around the seated car. This ellipsoid therefore travels
  // through anchored surfaces naturally, including on ramps and in both eyes.
  const clear=smoothstep(1,2.25,point.mul(vec3(1/3.8,1/3,1/6.5)).length());
  const wake=float(1).sub(smoothstep(4,11,point.x.abs()))
    .mul(smoothstep(-2,6,point.z)).mul(float(1).sub(smoothstep(12,34,point.z)))
    .mul(float(1).sub(smoothstep(6,13,point.y)));
  return clear.mul(float(1).sub(wake.mul(.94)));
}

// Every geometric border vanishes before the finite sheet ends. Keep this
// independent of the moving pattern so phase changes cannot expose a cut edge.
export function visionFieldFeather(point){
  const edge=point.min(vec2(1).sub(point));
  return smoothstep(0,.24,edge.x).mul(smoothstep(0,.20,edge.y));
}

export function createVisionPhaseMaterial({clock,amount,energy,reach,carPosition,detail=float(1),milkdrop=null,kind=0,opacity=.28}){
  const raw=attribute('position','vec3'),seed=attribute('visionSeed','float');
  const root=attribute('visionRoot','float'),surfaceUV=uv();
  // positionLocal contains each instance's route coordinates in r185. The
  // material field stays registered to that space as the car drives through.
  const p=positionLocal;
  // Broad phasing belongs on the vertices; interpolate it across the smooth
  // sheets instead of evaluating six trigonometric terms per covered pixel.
  const phase=varying(visionPhase(p.mul(.13),clock,seed.mul(.18)).mul(.86).add(.14),'visionFieldPhase');
  const drift=vec3(sin(p.z.mul(.13).add(clock.mul(.11))).mul(.22),
    sin(p.x.mul(.18).sub(clock.mul(.09))).mul(.18),cos(p.y.mul(.19).add(clock.mul(.08))).mul(.25))
    .mul(smoothstep(0,.22,root));
  const material=new THREE.MeshBasicNodeMaterial({
    name:['Vision / pavement unfolding','Vision / sky descending','Vision / surrounding fractal folds'][kind],
    transparent:true,depthWrite:false,blending:THREE.NormalBlending,
    side:THREE.DoubleSide,forceSinglePass:true,fog:false,toneMapped:false,
  });
  // Three r185 applies instancing before positionNode. Preserve positionLocal
  // here; assigning the raw attribute would collapse every copy to the origin.
  material.positionNode=positionLocal.add(drift);
  const distanceFade=varying(float(1).sub(smoothstep(reach.mul(.55),reach,positionWorld.xz.length())),'visionFieldDistance');
  const field=Fn(()=>{
    const q=vec2(p.x.add(p.z.mul(.37)),p.y.add(p.z.mul(.23))).mul(.24).toVar();
    const fold=q.toVar(),terrace=float(0).toVar();
    for(let i=0;i<3;i++){
      fold.assign(fold.abs().mul(1.73).sub(vec2(.78,.62)));
      const triangle=fold.x.abs().mul(.8660254).add(fold.y.mul(.5)).max(fold.y.negate());
      terrace.addAssign(cos(triangle.mul(5.5)).mul(.5).add(.5).mul(1/(i+2)));
    }
    const flower=float(0).toVar();
    If(detail.greaterThan(.5),()=>{
      const cell=fract(q.mul(.48)).sub(.5).toVar();
      // Squared ring distance removes seven square roots from the engraving.
      // Coarse/mobile fields skip the engraving, retaining their broad folds.
      const circle=cell.dot(cell).sub(.0841).abs().toVar();
      for(let i=0;i<6;i++){
        const a=i*Math.PI/3,c=cell.sub(vec2(Math.cos(a)*.29,Math.sin(a)*.29)).toVar();
        circle.assign(circle.min(c.dot(c).sub(.0841).abs()));
      }
      flower.assign(float(1).sub(smoothstep(float(.0046),fwidth(circle).mul(1.1).add(.0104),circle)));
    });
    const bands=sin(terrace.mul(15).add(clock.mul(.075))).mul(.5).add(.5).toVar();
    const spectral=cos(vec3(.3,2.4,4.5).add(terrace.mul(3.8)).add(p.z.mul(.035)).sub(clock.mul(.045)))
      .mul(.5).add(.5).toVar();
    spectral.assign(spectral.mul(spectral).mul(.65).add(.035));
    const lit=normalWorld.dot(vec3(.3,.8,.45).normalize()).abs().mul(.24).add(.76);
    const color=spectral.mul(bands.mul(.45).add(.65)).mul(lit)
      .add(spectral.zxy.mul(flower).mul(.42)).add(spectral.yzx.mul(bands.pow(5)).mul(.12)).toVar();
    if(milkdrop?.texture){
      If(milkdrop.uniforms.gate.greaterThan(.001),()=>{
        const sample=texture(milkdrop.texture,surfaceUV.add(vec2(sin(raw.y.mul(3).add(clock.mul(.07))).mul(.035),0))).rgb
          .mul(milkdrop.uniforms.gain??float(1));
        color.assign(mix(color,sample.mul(.55).add(color.mul(.5)),milkdrop.uniforms.gate.mul(.45)));
      });
    }
    const roots=smoothstep(0,.075,root);
    const clearance=visionPassageClearance(positionWorld.sub(carPosition));
    // Roof and side membranes leave the sky open even at maximum intensity.
    const alpha=phase.mul(visionFieldFeather(surfaceUV)).mul(roots).mul(amount.clamp())
      .mul(distanceFade).mul(clearance).mul(bands.mul(.22).add(.60)).mul(opacity*(kind===1?.55:kind===2?.7:1));
    return vec4(color.mul(energy.mul(.18).add(1.1)),alpha);
  })().toVar();
  material.colorNode=field.rgb;
  material.opacityNode=field.a;
  return material;
}
