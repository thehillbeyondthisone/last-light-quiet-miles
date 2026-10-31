import {Fn,If,vec2,vec3,vec4,float,sin,cos,atan,fract,smoothstep,mix,fwidth} from 'three/tsl';

// Report-informed interpretation: docs/techniques/dmt-vision.md. These graphs
// reshape the existing surfaces and sky; they do not introduce spatial meshes.
const ink=(distance,width=.009)=>float(1).sub(smoothstep(float(width),float(width).add(fwidth(distance).mul(.85).max(.002)),distance.abs()));
const hexCell=p=>{
  const period=vec2(1,1.7320508);
  const a=fract(p.div(period)).mul(period).sub(period.mul(.5));
  const b=fract(p.sub(period.mul(.5)).div(period)).mul(period).sub(period.mul(.5));
  return a.dot(a).lessThan(b.dot(b)).select(a,b);
};
const prism=phase=>cos(vec3(.15,2.25,4.35).add(phase)).mul(.44).add(.5);
const defaultForm=()=>vec4(.35,.4,1,1);

// This one field supplies both the light and physical material descriptor.
// A continuous fold bends an entire band before its smaller cells divide.
const foldCoordinates=Fn(([point,clock,form])=>{
  const angle=form.y.mul(.65).add(sin(clock.mul(.035)).mul(.06));
  const c=cos(angle),s=sin(angle);
  const p=vec2(point.x.mul(c).sub(point.y.mul(s)),point.x.mul(s).add(point.y.mul(c)))
    .mul(sin(clock.mul(.21)).mul(.035).add(1)).toVar();
  const hinge=sin(p.x.mul(.65).add(clock.mul(.11))).mul(form.y).mul(.55);
  const opening=mix(p.y,p.y.abs().sub(.42),form.y.mul(.72));
  return vec2(p.x.add(sin(p.y.mul(.6).sub(clock.mul(.08))).mul(form.y).mul(.24)),opening.add(hinge));
});

// x: smooth relief, y: contour coordinate, z: bevel, w: cavity.
// Morph changes shape and subdivision, while fold remains an independent axis.
const formProfile=Fn(([q,clock,form])=>{
  const morph=form.x.clamp(),corridor=smoothstep(.08,.52,morph).mul(float(1).sub(smoothstep(.58,1,morph)));
  const nested=smoothstep(.48,.98,morph);
  const h=hexCell(q).toVar();
  const square=fract(vec2(q.x.add(q.y.mul(.16)),q.y).mul(.86)).sub(.5).toVar();
  const hexRadius=h.x.abs().max(h.x.abs().mul(.5).add(h.y.abs().mul(.8660254)));
  const diamond=square.x.abs().add(square.y.abs()).mul(.64);
  const corridorRadius=square.x.abs().max(square.y.abs().mul(.65));
  const contour=mix(hexRadius,corridorRadius,corridor.mul(.88))
    .mix(diamond,nested.mul(.9)).toVar();
  const inner=sin(contour.mul(mix(float(19),float(35),nested)).sub(morph.mul(4))
    .add(sin(q.y.mul(.7).add(clock.mul(.09))).mul(form.y).mul(.5))).mul(.5).add(.5).toVar();
  const bevel=smoothstep(.25,.38,contour).mul(float(1).sub(smoothstep(.39,.48,contour))).toVar();
  const cavity=float(1).sub(smoothstep(.035,.22,contour)).toVar();
  const relief=float(.14).add(bevel.mul(.53)).add(inner.pow(3).mul(.20))
    .sub(cavity.mul(.11)).clamp();
  return vec4(relief,contour,bevel,cavity);
});

const relief=Fn(([point,clock,amount,detail,form])=>{
  const descriptor=vec3(0,.8,0).toVar();
  If(amount.greaterThan(.001),()=>{
    const q=foldCoordinates(point,clock,form).toVar();
    const surface=formProfile(q,clock,form).toVar();
    const finish=form.w.clamp();
    // The broad profile is deliberately independent of the fine-detail branch:
    // low quality retains the same material form without tiny normal shimmer.
    const roughness=mix(float(.78),float(.25).add(surface.w.mul(.2)),finish);
    const metalness=finish.mul(surface.z.mul(.42).add(.12)).clamp();
    descriptor.assign(vec3(surface.x,roughness,metalness));
  });
  return descriptor;
});

const pattern=Fn(([point,clock,amount,detail,form])=>{
  const light=vec3(0).toVar();
  If(amount.greaterThan(.001),()=>{
    const q=foldCoordinates(point,clock,form).toVar();
    const surface=formProfile(q,clock,form).toVar();
    const contour=surface.y,morph=form.x.clamp(),finish=form.w.clamp();
    const nested=smoothstep(.35,.95,morph);
    const phase=contour.mul(13).add(q.x.mul(.31)).add(q.y.mul(.19))
      .sub(clock.mul(.12)).add(morph.mul(2)).toVar();
    const spectral=prism(phase).toVar();
    const seam=ink(contour.sub(.4),.009).toVar();
    const internal=ink(sin(contour.mul(30).sub(morph.mul(5))),.055)
      .mul(smoothstep(.06,.16,contour)).mul(float(1).sub(smoothstep(.32,.43,contour))).toVar();
    const rim=spectral.mul(seam.mul(.7).add(internal.mul(.24)));
    // A shaded enamel body, bronze bevel and a thin pearlescent membrane give
    // contours mass. Local light is strongest along the cavity rim, not inside.
    const bronze=mix(vec3(.075,.024,.008),vec3(.48,.23,.07),surface.z);
    const pearl=prism(phase.mul(.31).add(surface.x.mul(3))).mul(.28);
    const body=mix(bronze,pearl,finish.mul(.65)).mul(surface.x.mul(.6).add(.12))
      .mul(float(1).sub(surface.w.mul(.88))).mul(finish);
    const membrane=prism(phase.add(2)).mul(float(1).sub(surface.z)).mul(.025).mul(finish);
    light.assign(rim.add(body).add(membrane));
    If(detail.greaterThan(.5),()=>{
      const detailGain=form.z.clamp().mul(smoothstep(.15,.95,amount)).toVar();
      // Cells progressively reveal smaller angular chambers. Their position
      // comes from the same parent fold, so the transition remains coherent.
      const child=hexCell(q.mul(mix(float(2),float(3.8),nested))).toVar();
      const childShape=mix(child.length(),child.x.abs().add(child.y.abs()).mul(.73),nested);
      const engraving=ink(childShape.sub(.29),.008).mul(.29);
      const glyph=ink(child.x.abs().max(child.y.abs()).sub(.22),.007)
        .mul(smoothstep(.04,.13,child.x.abs())).mul(.20);
      const threads=ink(sin(contour.mul(73).add(q.x.mul(.45))),.065)
        .mul(surface.z).mul(.17);
      light.addAssign(prism(phase.add(1.7)).mul(engraving.add(glyph).add(threads)).mul(detailGain));
      // Sparse minority motif, revealed by intensity rather than required for
      // every chamber. It coalesces out of the parent surface.
      const cell=hexCell(q).toVar(),id=q.sub(cell).toVar();
      const rare=smoothstep(.91,.97,fract(sin(id.dot(vec2(127.1,311.7))).mul(43758.5453)));
      const lid=cell.y.abs().sub(float(1).sub(cell.x.div(.31).pow(2)).max(0).mul(.14));
      const eye=ink(lid,.009).mul(float(1).sub(smoothstep(.27,.33,cell.x.abs())))
        .add(ink(cell.length().sub(.075),.009));
      const reveal=smoothstep(1,1.45,amount).mul(nested).mul(detailGain).mul(rare)
        .mul(sin(clock.mul(.09)).mul(.5).add(.5));
      light.assign(mix(light,prism(phase.add(2.7)).mul(eye),reveal.mul(.65)));
    });
    light.assign(light.min(vec3(.95)));
  });
  return light;
});

export function visionPattern(point,clock,{amount=float(1),detail=float(1),scale=.32,form=defaultForm()}={}){
  return pattern(point.mul(scale),clock,amount,detail,form);
}

// Height is smooth and inexpensive: no color palette, line derivatives or
// additional full pattern samples. Caller applies its existing normal and fade.
export function visionRelief(point,clock,{amount=float(1),detail=float(1),scale=.32,form=defaultForm()}={}){
  return relief(point.mul(scale),clock,amount,detail,form);
}

const vault=Fn(([direction,clock,amount,detail,form])=>{
  const light=vec3(0).toVar();
  If(amount.greaterThan(.001),()=>{
    const d=direction.normalize().toVar();
    const axis=d.y.mul(.5).sub(d.z.mul(.8660254));
    const p=vec2(d.x,d.y.mul(.8660254).add(d.z.mul(.5))).div(axis.add(1).max(.14)).toVar();
    const radius=p.length().max(.004).toVar(),angle=atan(p.y,p.x).toVar();
    const corridor=smoothstep(.1,.55,form.x).mul(float(1).sub(smoothstep(.6,1,form.x)));
    const angularRadius=p.x.abs().max(p.y.abs()).mul(1.18);
    const architecture=mix(radius,angularRadius,corridor.mul(form.y));
    const depth=architecture.add(.10).log().mul(5.5)
      .sub(clock.mul(.12).mul(form.y.mul(.55).add(.45))).toVar();
    const hinge=sin(angle.mul(6).add(depth.mul(.32))).mul(form.y).mul(.35);
    const portalPhase=depth.add(hinge).mul(3).toVar();
    const portals=ink(sin(portalPhase),.055);
    const ribs=ink(sin(angle.mul(12).add(depth.mul(form.y.mul(.6)))),.045).mul(.5);
    // Logarithmic coordinates continue to supply an illusion of recesses on
    // the existing sphere. Their round/rectilinear profile unfolds with form.
    const chamberUV=vec2(angle.abs().mul(form.y.mul(1.27).add(3.8197186)),
      depth.mul(form.x.mul(.8).add(1.2)));
    const field=pattern(chamberUV,clock,amount,detail,form);
    const color=prism(depth.mul(.65).sub(clock.mul(.035)));
    const bevel=sin(portalPhase).mul(.5).add(.5).pow(10);
    const bronze=vec3(.34,.15,.045).mul(bevel).mul(form.w).mul(.13);
    const core=smoothstep(.025,.15,radius);
    light.assign(field.mul(.78).add(color.mul(portals.mul(.37).add(ribs.mul(.2))))
      .add(bronze).mul(core).add(vec3(.009,.004,.018)));
    light.assign(light.min(vec3(.95)));
  });
  return light;
});

export function visionVault(direction,clock,amount,detail,form=defaultForm()){
  return vault(direction,clock,amount,detail,form);
}
