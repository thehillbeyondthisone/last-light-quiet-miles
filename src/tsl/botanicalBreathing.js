import {Fn,If,float,vec2,vec3,vec4,sin,cos,smoothstep,mix,mx_noise_float,texture,fwidth,
  positionView,positionGeometry,positionLocal,normalGeometry,modelWorldMatrix,modelWorldMatrixInverse,transformNormalToView,
  materialColor,materialNormal,materialRoughness,faceDirection} from 'three/tsl';

// Reference: HofmannsDreamLab's botanical room (Reddit 1xemb9u). Original
// procedural interpretation: authored foliage, local tissue flow and growth.
// Three spatial rhythms avoid an obvious room-wide inhale/erase/exhale loop.
export const botanicalPressure=Fn(([p,clock])=>{
  const lag=sin(p.x.mul(.73).add(p.y.mul(.51))).mul(.55);
  const phase=clock.mul(.91).add(lag).add(sin(clock.mul(.11).add(p.x.mul(.21))).mul(.37));
  const slow=sin(clock.mul(.62).add(p.x.mul(1.51)).add(p.y.mul(.67))
    .add(sin(clock.mul(.15).sub(p.x.mul(.4))).mul(.5)));
  const quick=sin(clock.mul(1.19).sub(p.x.mul(.91)).add(p.y.mul(1.21)).add(1.8));
  return sin(phase.add(sin(phase).mul(.16))).mul(.26).add(slow.mul(.15)).add(quick.mul(.09)).add(.5);
});

// Stable material roots stretch and curl locally; slow drift changes the tissue
// without a translating screen-space overlay. Same flow carries veins and fill.
export const botanicalCoordinates=Fn(([p,clock])=>{
  const pressure=botanicalPressure(p.mul(.65),clock).sub(.5);
  const t=clock.mul(.024);
  const tissue=vec2(mx_noise_float(vec3(p.mul(.44),t)),
    mx_noise_float(vec3(p.mul(.44).add(vec2(19.1,7.7)),t.add(3.4))));
  return p.add(tissue.mul(pressure.mul(.85).add(.46)))
    .add(vec2(sin(p.y.mul(1.3).add(pressure)),cos(p.x.mul(1.17).sub(pressure))).mul(pressure).mul(.24))
    .add(vec2(sin(p.y.mul(5).add(clock.mul(.63))),cos(p.x.mul(4.4).sub(clock.mul(.77)))).mul(pressure).mul(.025));
});

// Continuous material structure, shared by fragment relief and vertex swelling.
// Time moves through a 3D field: chambers divide, folds join and shapes change
// identity instead of merely exposing another part of a fixed botanical drawing.
// x signed height [-1,1], y fold coordinate, z openness [0,1], w cavity [0,1].
export const livingTissue=Fn(([point,clock])=>{
  const p=point.mul(.92).toVar();
  p.addAssign(vec2(sin(p.y.mul(.77).add(clock.mul(.075))),
    cos(p.x.mul(.83).sub(clock.mul(.061)))).mul(.24));
  const parent=mx_noise_float(vec3(p.mul(.71),clock.mul(.041))).toVar();
  const child=mx_noise_float(vec3(p.mul(1.73).add(parent.mul(.64)),clock.mul(.067).add(13.7))).toVar();
  const opening=botanicalPressure(point.mul(.73),clock.mul(.67).add(1)).mul(.72).add(.14).toVar();
  const phase=p.x.mul(.42).add(p.y.mul(.31)).add(parent.mul(2.3)).add(child.mul(.66))
    .add(sin(clock.mul(.14).add(p.y.mul(.4))).mul(.21)).toVar();
  const lobe=sin(phase.mul(6.5).add(opening.mul(1.3))).mul(.5).add(.5).toVar();
  const rounded=smoothstep(.08,.92,lobe);
  const height=rounded.mul(.76).add(child.mul(.18)).add(opening.mul(.08)).mul(2).sub(1).clamp(-1,1);
  const cavity=float(1).sub(smoothstep(.11,.39,lobe));
  return vec4(height,phase,opening,cavity);
});

const tissueInk=(d,width=.035)=>float(1).sub(smoothstep(float(width),
  float(width).add(fwidth(d).mul(.9).max(.002)),d.abs()));

// R: leaf body, G: veins/outline, B: development from stem to tip, A: coverage.
// Two irregular, overlapping foliage scales; a third fine layer is budgeted off
// on mobile and fades with projected distance. This replaces noise contour ink.
export const botanicalField=Fn(([point,clock,detail,map,substrate,seed,rawPoint])=>{
  const p=point.add(seed.mul(vec2(1.7,.91)));
  const q=botanicalCoordinates(p,clock).toVar();
  const a=map.sample(q.div(12).add(vec2(.17,.31))).toVar();
  const second=vec2(q.x.mul(.81).sub(q.y.mul(.59)),q.x.mul(.59).add(q.y.mul(.81)));
  const b=map.sample(second.mul(1.73).div(12).add(vec2(.57,.12))).toVar();
  const first=botanicalPressure(p.mul(.72),clock).toVar();
  const next=botanicalPressure(p.mul(1.1).add(vec2(6.7,3.1)),clock.mul(.79).add(2.3)).toVar();
  // Age is per-pixel along each sprout, so its tip advances before that leaf's
  // mature veins show. The second family keeps growing while the first relaxes.
  const frontA=first.mul(.83).add(.22).add(substrate.sub(.5).mul(.13));
  const frontB=next.mul(.82).add(.23).add(substrate.sub(.5).mul(.10));
  const maturityA=smoothstep(-.02,.23,frontA.sub(a.b));
  const maturityB=smoothstep(-.02,.23,frontB.sub(b.b));
  // Packed tissue is highest at the midrib. Growing blades open sideways from
  // that ridge as well as lengthening along their development gradient.
  const widthA=float(.79).sub(maturityA.mul(.73));
  const widthB=float(.79).sub(maturityB.mul(.73));
  const bladeA=smoothstep(widthA,widthA.add(.10),a.r.max(a.g.mul(.9)));
  const bladeB=smoothstep(widthB,widthB.add(.10),b.r.max(b.g.mul(.9)));
  // The reveal band is narrower than a blade's development gradient, ensuring
  // its tip advances instead of fading the whole blade at once. R/G already
  // include antialias coverage; applying atlas alpha again would thin the veins.
  const revealA=smoothstep(-.025,.025,frontA.sub(a.b)).mul(bladeA);
  const revealB=smoothstep(-.025,.025,frontB.sub(b.b)).mul(bladeB);
  const bodyA=a.r.mul(revealA),bodyB=b.r.mul(revealB);
  const inkA=a.g.mul(revealA).mul(smoothstep(.03,.09,frontA.sub(a.b)));
  const inkB=b.g.mul(revealB).mul(smoothstep(.03,.09,frontB.sub(b.b)));
  const micro=vec2(0).toVar();
  If(detail.greaterThan(.01),()=>{
    const c=map.sample(q.mul(3.2).div(12).add(vec2(.81,.67)));
    const reveal=smoothstep(-.025,.025,next.mul(.7).add(.20).sub(c.b));
    micro.assign(vec2(c.r,c.g).mul(reveal).mul(detail).mul(.60));
  });
  const tissue=bodyA.mul(.88).add(bodyB.mul(.75)).add(micro.x).clamp().toVar();
  const ink=inkA.add(inkB.mul(.9)).add(micro.y).clamp().toVar();
  const hue=sin(p.x.mul(.51).add(p.y.mul(.73)).add(first.mul(1.9))).mul(.5).add(.5);
  const turquoise=vec3(.055,.34,.29),violet=vec3(.36,.095,.47),ochre=vec3(.50,.27,.065);
  const leafColor=mix(turquoise,violet,hue);
  const gilded=mix(leafColor,ochre,smoothstep(.72,.96,sin(p.y.mul(1.7).add(next.mul(2))).mul(.5).add(.5)).mul(.72));
  const bodyColor=mix(vec3(.5),gilded,tissue.mul(.84));
  const fresh=bodyA.mul(float(1).sub(smoothstep(.025,.15,frontA.sub(a.b))))
    .add(bodyB.mul(float(1).sub(smoothstep(.025,.15,frontB.sub(b.b))))).clamp();
  const pigment=mix(bodyColor,gilded.mul(.78),ink.mul(.96)).add(vec3(.10,.04,-.02).mul(fresh));
  // Broad rounded leaf bodies support the relief, never subpixel vein strokes.
  // The anatomical field now supplies the material's body and recesses. Atlas
  // veins survive only as small insets; the large forms continuously re-form.
  const life=livingTissue(rawPoint,clock).toVar();
  const innerLife=vec4(life).toVar();
  If(detail.greaterThan(.01),()=>{
    innerLife.assign(livingTissue(rawPoint.mul(2.8).add(vec2(1.7,4.3)),clock.mul(.93)));
  });
  const outerMembrane=life.x.mul(.5).add(.5);
  const membrane=mix(life.x,innerLife.x,.68).mul(.5).add(.5).toVar();
  const ridge=membrane.pow(1.8);
  const ceramicHue=smoothstep(.16,.84,sin(innerLife.y.mul(1.4).add(rawPoint.y.mul(.41))
    .add(life.z.mul(1.6))).mul(.5).add(.5));
  const enamel=mix(vec3(.16,.48,.44),vec3(.47,.28,.56),ceramicHue);
  const pearl=mix(vec3(.55,.63,.62),enamel,.55);
  const shell=pearl.mul(ridge.mul(.28).add(.84)).mul(float(1).sub(innerLife.w.mul(.13)));
  const engraved=float(0).toVar();
  If(detail.greaterThan(.01),()=>{
    const fine=mx_noise_float(vec3(rawPoint.mul(6.1).add(innerLife.y.mul(.35)),clock.mul(.12).add(31)));
    engraved.assign(tissueInk(sin(innerLife.y.mul(38).add(fine.mul(2.8)).add(life.z.mul(.8))),.045)
      .mul(detail).mul(smoothstep(.18,.55,membrane)));
  });
  const inset=mix(vec3(.13,.39,.37),vec3(.43,.23,.48),ceramicHue).mul(engraved).mul(.17);
  const bodyPigment=shell.add(inset);
  return vec4(mix(pigment,bodyPigment,.86),
    outerMembrane.mul(.055).add(membrane.mul(.08)).add(ridge.mul(.02)).add(.025));
});

const surfaceNormal=Fn(([base,height,strength])=>{
  const dx=positionView.dFdx(),dy=positionView.dFdy(),n=base.normalize();
  const r1=dy.cross(n),r2=n.cross(dx),det=dx.dot(r1).mul(faceDirection);
  const gradient=r1.mul(height.dFdx()).add(r2.mul(height.dFdy())).mul(det.sign());
  return n.mul(det.abs().max(.000001)).sub(gradient.mul(strength)).normalize();
});

/** Retains the authored substrate and its grain/normal. Growth and local pressure
 * share roots; material type changes patch scale, pigment and surface finish.
 * Both amounts zero restore all original material channels exactly. */
export function applyBotanicalSurface(material,{point,clock,amount,detail=float(1),
  patternAmount=amount,fade=float(1),scale=2.2,relief=.09,atlas,substrate=float(.5),kind='plaster',seed=0}={}){
  if(!atlas)throw new Error('Botanical surfaces require the packed foliage atlas');
  const reach=float(1).sub(smoothstep(6,12,positionView.z.abs()));
  const weight=amount.clamp().max(patternAmount.clamp().mul(.65)).mul(fade);
  const inkWeight=patternAmount.clamp().mul(fade);
  const field=botanicalField(point.mul(scale),clock,detail.mul(reach),texture(atlas),substrate,float(seed),point);
  const base=material.colorNode||materialColor.rgb;
  const normal=material.normalNode||materialNormal;
  const roughness=material.roughnessNode||materialRoughness;
  const dye=field.rgb.mul(2);
  // A material body with shaded recesses replaces the flat pigment-only finish.
  const body=smoothstep(.025,.085,field.w);
  const bodyShade=body.mul(.44).add(.70);
  material.colorNode=mix(base,base.mul(dye).mul(bodyShade),inkWeight.mul(kind==='fabric'?1:.9));
  const height=field.w.mul(2.8).mul(inkWeight).add(botanicalPressure(point,clock).mul(.045).mul(amount.clamp()));
  material.normalNode=mix(normal,surfaceNormal(normal,height,float(relief)),weight).normalize();
  const roundedFinish=mix(roughness,float(kind==='fabric'?.59:.44),body);
  material.roughnessNode=mix(roughness,roundedFinish,inkWeight);
  return {field,weight};
}

// Public sampler uses the same unscaled world projection as the visible tissue.
// Shared world displacement keeps crown, skirting and picture attached.
export const botanicalDisplacement=Fn(([world,clock,amount])=>{
  const point=vec2(world.x.add(world.z.mul(.6)),world.y.add(world.z.mul(.8)));
  return tissueRoomDisplacement(world,clock,amount,livingTissue(point,clock));
});

const tissueRoomDisplacement=Fn(([world,clock,amount,tissue])=>{
  const point=vec2(world.x.add(world.z.mul(.6)),world.y.add(world.z.mul(.8)));
  const breath=botanicalPressure(point.mul(.55),clock).sub(.5).mul(2);
  const pin=smoothstep(0,.6,world.y.max(0));
  const shared=vec3(sin(world.z.mul(.67).add(world.y.mul(.63))).mul(.11),
    sin(world.x.mul(.79).add(world.z.mul(.55))).mul(.04),
    cos(world.x.mul(.64).sub(world.y.mul(.48))).mul(.15)).mul(breath).mul(.45);
  // A continuous room-space direction turns inward at the wall corner. It is
  // independent of each mesh normal, so both sides of a joint get the same bend.
  const direction=vec3(smoothstep(1.5,3.9,world.x).mul(-.8),
    smoothstep(2.2,3.4,world.y).mul(-.35),float(1).sub(smoothstep(-.4,1.1,world.z)));
  const inward=direction.div(direction.length().max(1));
  // Restrict the slope as well as the amplitude: deep ridges can fold thin
  // picture layers through each other even when every position stays finite.
  const coupled=inward.mul(tissue.x.clamp(-1,1)).mul(.025).mul(amount.clamp());
  return shared.mul(amount.clamp(0,1.5)).add(coupled).mul(pin);
});

// Broad wall bubbles are a second rolling layer, separate from the fine tissue.
// Every attached mesh samples this same world-only field; there is no face-normal
// switch at a corner. The upper-room mask leaves the couch's own rolling primary.
const rollingRoomDisplacement=Fn(([world,clock,amount,rolling])=>{
  const back=float(1).sub(smoothstep(-1.64,-1.15,world.z));
  const right=smoothstep(3.0,3.74,world.x);
  const ceiling=smoothstep(3.0,3.34,world.y);
  const upper=smoothstep(1.38,1.85,world.y);
  const region=back.max(right).mul(upper).max(ceiling);
  const direction=vec3(right.negate(),ceiling.mul(-.5),back);
  const inward=direction.div(direction.length().max(1));
  const phase=world.x.mul(.82).add(world.z.mul(.53)).add(world.y.mul(.28)).sub(clock.mul(.50));
  const bubble=cos(phase).mul(.5).add(.5).pow(2);
  const fullness=cos(world.x.mul(.27).add(world.z.mul(.33)).sub(clock.mul(.19)))
    .mul(.08).add(.92);
  const gain=amount.clamp(0,1.5).mul(rolling.clamp(0,1.5));
  const volume=bubble.mul(fullness).mul(.16).mul(gain).min(.12);
  const ground=smoothstep(0,.6,world.y.max(0));
  return inward.mul(volume).mul(region).mul(ground);
});

// Visible tissue now causes the local bulge: its signed ridge height and open
// membrane drive normal displacement directly. Quiet settling remains, while
// the underside and seams stay supported. Restrained volume preserves the
// gathered fabric's small bevels rather than inverting them at a tissue trough.
const cushionDisplacement=Fn(([p,normal,halfSize,clock,amount,seed,tissue,strength])=>{
  const q=p.div(halfSize).clamp(-1,1).toVar();
  const tangentMask=vec3(1).sub(normal.abs());
  const support=smoothstep(-1,-.55,q.y);
  const tangents=vec3(1).sub(q.abs().pow(4).mul(tangentMask)).clamp(.025,1);
  const body=tangents.x.mul(tangents.y).mul(tangents.z);
  const volume=tissue.x.mul(.018).add(tissue.z.mul(.012)).clamp(-.018,.03);
  const gain=amount.clamp(0,1.5).mul(strength).min(1).mul(support).mul(body);
  const turn=sin(clock.mul(.21).add(seed)).mul(.006).mul(tissue.z);
  const settle=vec3(p.z.mul(turn),tissue.x.mul(.004),p.x.mul(turn).negate());
  const delta=normal.mul(volume).add(settle).mul(gain);
  return delta.mul(float(.035).div(delta.length().max(.035)));
});

// A separate slow, outward-only bubble travels across the couch in world space.
// Its wavelength spans several cushions, while the local support envelope keeps
// the underside and stitched perimeter seated. This does not alter fine tissue.
const rollingCushionDisplacement=Fn(([p,normal,halfSize,world,clock,amount,rolling,seed,strength])=>{
  const q=p.div(halfSize).clamp(-1,1);
  const support=smoothstep(-1,-.55,q.y);
  const tangentMask=vec3(1).sub(normal.abs());
  const tangents=vec3(1).sub(q.abs().pow(4).mul(tangentMask)).clamp(.025,1);
  const body=tangents.x.mul(tangents.y).mul(tangents.z);
  const phase=world.x.mul(1.15).add(world.y.mul(.45)).add(world.z.mul(.25))
    .sub(clock.mul(.65)).add(seed.mul(.18));
  const bubble=cos(phase).mul(.5).add(.5).pow(2);
  const fullness=cos(world.x.mul(.73).add(world.z.mul(.58)).sub(clock.mul(.41)).add(seed.mul(.47)))
    .mul(.1).add(.9);
  const gain=amount.clamp(0,1.5).mul(rolling.clamp(0,1.5)).mul(strength);
  const volume=bubble.mul(fullness).mul(.22).mul(gain).min(.16);
  return normal.mul(volume).mul(support).mul(body);
});

// Carry authored smooth normals and relief along with the bend. The deformation
// differential is evaluated at vertices and interpolated, avoiding the visible
// triangle boundaries produced by fragment derivatives of a bent flat wall.
const bentSurfaceNormal=Fn(([base,original,deformed])=>{
  const before=original.normalize(),after=deformed.normalize();
  const axis=before.cross(after);
  const cosine=before.dot(after).clamp(-.99,1);
  return base.add(axis.cross(base)).add(axis.cross(axis.cross(base)).div(cosine.add(1))).normalize();
});

export function applyBotanicalDeformation(material,{clock,amount,kind='room',size=[1,1,1],seed=0,strength=1,
  rolling=float(.75)}){
  const halfSize=vec3(...size.map(v=>Math.max(.001,v*.5)));
  const deform=p=>{
    const world=modelWorldMatrix.mul(vec4(p,1)).xyz;
    const point=vec2(world.x.add(world.z.mul(.6)),world.y.add(world.z.mul(.8)));
    // Reuse one tissue sample for shared motion and local cushion volume. The
    // normal differential repeats this at two nearby vertices, not per pixel.
    const tissue=livingTissue(point,clock).toVar();
    const delta=tissueRoomDisplacement(world,clock,amount,tissue)
      .add(rollingRoomDisplacement(world,clock,amount,rolling));
    let result=p.add(modelWorldMatrixInverse.mul(vec4(delta,0)).xyz);
    if(kind==='cushion')result=result.add(cushionDisplacement(p,normalGeometry,
      halfSize,clock,amount,float(seed),tissue,float(strength)))
      .add(rollingCushionDisplacement(p,normalGeometry,halfSize,world,clock,amount,
        rolling,float(seed),float(strength)));
    return result;
  };
  const origin=deform(positionGeometry);
  material.positionNode=(material.positionNode||positionLocal).add(origin.sub(positionGeometry));
  const n=normalGeometry.normalize();
  const reference=n.z.abs().lessThan(.9).select(vec3(0,0,1),vec3(0,1,0));
  const tangent=reference.cross(n).normalize(),bitangent=n.cross(tangent);
  const dx=deform(positionGeometry.add(tangent.mul(.005))).sub(origin);
  const dy=deform(positionGeometry.add(bitangent.mul(.005))).sub(origin);
  const normal=transformNormalToView(dx.cross(dy).normalize()).toVarying();
  const original=transformNormalToView(n).toVarying();
  material.normalNode=bentSurfaceNormal(material.normalNode||materialNormal,original,normal);
}
