import {Fn,If,vec2,vec3,vec4,float,sin,cos,atan,fract,smoothstep,mix,fwidth} from 'three/tsl';
import {DMT_BREATH_RATE,DMT_BREATH_DRIFT,DMT_BREATH_WARP} from '../z31/dmtSenses.js';

export const visionBreath=clock=>sin(clock.mul(DMT_BREATH_RATE).add(sin(clock.mul(DMT_BREATH_DRIFT)).mul(DMT_BREATH_WARP))).mul(.5).add(.5);

// Report-informed interpretation: docs/techniques/dmt-vision.md. These graphs
// reshape the existing surfaces and sky; they do not introduce spatial meshes.
const ink=(distance,width=.009)=>float(1).sub(smoothstep(float(width),float(width).add(fwidth(distance).mul(.85).max(.002)),distance.abs()));
const hexCell=p=>{
  const period=vec2(1,1.7320508);
  const a=fract(p.div(period)).mul(period).sub(period.mul(.5));
  const b=fract(p.sub(period.mul(.5)).div(period)).mul(period).sub(period.mul(.5));
  return a.dot(a).lessThan(b.dot(b)).select(a,b);
};
// Narrow spectral lobes keep adjacent jewel colors saturated. Broad cosine
// palettes mix too much white once the enamel, rims and sky are composited.
const prism=phase=>{
  const lobe=cos(vec3(.15,2.25,4.35).add(phase)).mul(.5).add(.5).toVar();
  return lobe.mul(lobe).mul(.94).add(.006);
};
const defaultForm=()=>vec4(.35,.4,1,1);

// This one field supplies both the light and physical material descriptor.
// A continuous fold bends an entire band before its smaller cells divide.
const foldCoordinates=Fn(([point,clock,form])=>{
  const angle=form.y.mul(.65).add(sin(clock.mul(.035)).mul(.06));
  const c=cos(angle),s=sin(angle);
  const p=vec2(point.x.mul(c).sub(point.y.mul(s)),point.x.mul(s).add(point.y.mul(c)))
    .mul(visionBreath(clock).sub(.5).mul(form.y.mul(.085).add(.025)).add(1)).toVar();
  const hinge=sin(p.x.mul(.65).add(clock.mul(.11))).mul(form.y).mul(.55);
  const opening=mix(p.y,p.y.abs().sub(.42),form.y.mul(.72));
  return vec2(p.x.add(sin(p.y.mul(.6).sub(clock.mul(.08))).mul(form.y).mul(.24)),opening.add(hinge));
});

// x: smooth relief, y: contour coordinate, z: bevel, w: cavity.
// Morph changes shape and subdivision, while fold remains an independent axis.
const formProfile=Fn(([q,clock,form,h])=>{
  const morph=form.x.clamp(),corridor=smoothstep(.08,.52,morph).mul(float(1).sub(smoothstep(.58,1,morph)));
  const nested=smoothstep(.48,.98,morph);
  const hexRadius=h.x.abs().max(h.x.abs().mul(.5).add(h.y.abs().mul(.8660254)));
  // Every parent profile uses the same nearest hex cell. Mixing in an
  // unrelated square fract grid cut the enamel and relief at cell boundaries.
  // Radial and hexagonal distances agree across the shared hexagonal edges.
  const roundRadius=h.length().mul(.90);
  const contour=mix(hexRadius,roundRadius,corridor.mul(.88))
    .mix(hexRadius.mul(.84).add(roundRadius.mul(.16)),nested.mul(.9)).toVar();
  const inner=sin(contour.mul(mix(float(19),float(35),nested)).sub(morph.mul(4))
    .add(sin(q.y.mul(.7).add(clock.mul(.09))).mul(form.y).mul(.5))).mul(.5).add(.5).toVar();
  const bevel=smoothstep(.25,.38,contour).mul(float(1).sub(smoothstep(.39,.48,contour))).toVar();
  const cavity=float(1).sub(smoothstep(.035,.22,contour)).toVar();
  const terrace=smoothstep(.16,.22,contour).mul(float(1).sub(smoothstep(.29,.35,contour)));
  const relief=float(.14).add(bevel.mul(.43)).add(terrace.mul(.18)).add(inner.pow(3).mul(.20))
    .sub(cavity.mul(.11)).clamp();
  return vec4(relief,contour,bevel,cavity);
});

const relief=Fn(([point,clock,amount,detail,form])=>{
  const descriptor=vec3(0,.8,0).toVar();
  If(amount.greaterThan(.001),()=>{
    const q=foldCoordinates(point,clock,form).toVar();
    const surface=formProfile(q,clock,form,hexCell(q)).toVar();
    const finish=form.w.clamp();
    // The broad profile is deliberately independent of the fine-detail branch:
    // low quality retains the same material form without tiny normal shimmer.
    const roughness=mix(float(.78),float(.25).add(surface.w.mul(.2)),finish);
    const metalness=finish.mul(surface.z.mul(.42).add(.12)).clamp();
    descriptor.assign(vec3(surface.x,roughness,metalness));
  });
  return descriptor;
});

const pattern=Fn(([point,clock,amount,detail,form,maskFaces])=>{
  const light=vec3(0).toVar();
  If(amount.greaterThan(.001),()=>{
    const q=foldCoordinates(point,clock,form).toVar();
    const cell=hexCell(q).toVar();
    const surface=formProfile(q,clock,form,cell).toVar();
    const contour=surface.y,morph=form.x.clamp(),finish=form.w.clamp();
    const nested=smoothstep(.35,.95,morph);
    const phase=contour.mul(13).add(q.x.mul(.31)).add(q.y.mul(.19))
      .sub(clock.mul(.12)).add(morph.mul(2)).toVar();
    const spectral=prism(phase).toVar();
    const seam=ink(contour.sub(.4),.009).toVar();
    const internal=ink(sin(contour.mul(30).sub(morph.mul(5))),.055)
      .mul(smoothstep(.06,.16,contour)).mul(float(1).sub(smoothstep(.32,.43,contour))).toVar();
    const rim=spectral.mul(seam.mul(.40).add(internal.mul(.16)));
    // A shaded enamel body, bronze bevel and a thin pearlescent membrane give
    // contours mass. Local light is strongest along the cavity rim, not inside.
    const bronze=mix(vec3(.035,.009,.004),vec3(.42,.17,.025),surface.z);
    const pearl=spectral.mul(.64);
    const body=mix(bronze,pearl,finish.mul(.86)).mul(surface.x.mul(1.05).add(.12))
      .mul(float(1).sub(surface.w.mul(.97))).mul(finish);
    const inlay=spectral.zxy.mul(internal).mul(.23).mul(finish);
    // Interconnected warm/cool conduits make the chambers read as one living
    // lattice. They continue in route coordinates across every cell boundary.
    const current=q.y.add(sin(q.x.mul(1.8).sub(clock.mul(.065))).mul(.28));
    const nerves=ink(sin(current.mul(5.441398)),.032).mul(.12)
      .add(ink(sin(q.x.mul(6.2831853)),.035).mul(.075));
    const nodeGlow=float(1).sub(smoothstep(.025,.22,cell.length())).pow(2);
    light.assign(rim.add(body.mul(1.4)).add(inlay)
      .add(mix(vec3(.015,.37,.34),vec3(.65,.16,.018),visionBreath(clock))
        .mul(nerves.add(nodeGlow.mul(.12))).mul(finish)));
    // The supplied references guide a copper / teal eye on surfaces and paired
    // eyes on the vault's repeated masks. These are analytic material motifs,
    // with no face meshes, texture uploads or extra full-screen passes.
    If(form.x.greaterThan(.22),()=>{
      const reveal=smoothstep(.22,.70,morph).mul(finish).mul(amount.clamp()).toVar();
      const eyeP=vec2(mix(cell.x,cell.x.abs().sub(.18),maskFaces),cell.y.sub(maskFaces.mul(.10)))
        .mul(mix(vec2(1),vec2(2.6,2),maskFaces)).toVar();
      const lid=eyeP.y.abs().sub(float(1).sub(eyeP.x.div(.38).pow(2)).max(0).mul(.16)).toVar();
      const span=float(1).sub(smoothstep(.35,.39,eyeP.x.abs()));
      const eyeFill=float(1).sub(smoothstep(-.008,.012,lid));
      const irisRadius=eyeP.length().toVar();
      const iris=float(1).sub(smoothstep(.115,.14,irisRadius));
      const pupil=float(1).sub(smoothstep(.047,.065,irisRadius));
      const strands=sin(eyeP.x.mul(73).add(eyeP.y.mul(21))).mul(.5).add(.5);
      const irisColor=mix(vec3(.014,.09,.075),vec3(.07,.50,.34),strands).mul(float(1).sub(pupil.mul(.98)));
      const eyeColor=mix(vec3(.027,.012,.009),irisColor,iris);
      If(maskFaces.greaterThan(.5),()=>{
        const jaw=cell.x.abs().mul(cell.y.negate().max(0).mul(2).add(2.2)).max(cell.y.abs().mul(1.35));
        const head=float(1).sub(smoothstep(.78,.86,jaw));
        const copper=mix(vec3(.12,.016,.005),vec3(.48,.12,.018),surface.x);
        light.assign(mix(light,copper.add(spectral.mul(.12)),head.mul(reveal).mul(.72)));
        const nose=ink(cell.x.abs().sub(cell.y.negate().add(.04).mul(.22)),.009)
          .mul(smoothstep(-.19,-.13,cell.y)).mul(float(1).sub(smoothstep(.025,.08,cell.y)));
        const mouth=ink(cell.y.add(.25).add(cell.x.mul(cell.x).mul(.4)),.009)
          .mul(float(1).sub(smoothstep(.11,.16,cell.x.abs())));
        light.mulAssign(float(1).sub(nose.add(mouth).mul(reveal).mul(.85)));
        // Brow meridians and a small forehead jewel suggest anatomical energy
        // without introducing face geometry or another pattern sample.
        const meridian=ink(cell.x.abs().sub(cell.y.add(.29).mul(.32)),.012)
          .mul(smoothstep(-.27,.12,cell.y)).mul(float(1).sub(smoothstep(.38,.48,cell.y)));
        const brow=ink(cell.y.sub(.20).add(cell.x.mul(cell.x).mul(.65)),.010)
          .mul(float(1).sub(smoothstep(.25,.36,cell.x.abs())));
        const jewel=cell.sub(vec2(0,.34)).length();
        light.addAssign(vec3(.02,.43,.37).mul(meridian).add(vec3(.65,.23,.035).mul(brow))
          .add(vec3(.03,.58,.46).mul(float(1).sub(smoothstep(.018,.055,jewel))))
          .mul(reveal).mul(.72));
      });
      light.assign(mix(light,eyeColor,eyeFill.mul(span).mul(reveal).mul(.94)));
      light.addAssign(vec3(.58,.19,.025).mul(ink(lid,.014)).mul(span).mul(reveal).mul(.55));
    });
    If(detail.greaterThan(.5),()=>{
      const detailGain=form.z.clamp().mul(smoothstep(.15,.95,amount)).toVar();
      // Cells progressively reveal smaller angular chambers. Their position
      // comes from the same parent fold, so the transition remains coherent.
      const child=hexCell(q.mul(mix(float(2),float(3.8),nested))).toVar();
      const childShape=child.x.abs().mul(.8660254).add(child.y.mul(.5)).max(child.y.negate());
      const childRadius=child.x.abs().max(child.x.abs().mul(.5).add(child.y.abs().mul(.8660254)));
      const childFeather=float(1).sub(smoothstep(.36,.48,childRadius));
      const engraving=ink(childShape.sub(.29),.012).mul(.38);
      // A smaller inset in every parent chamber creates a visible hierarchy,
      // rather than an unrelated screen-space noise or rainbow overlay.
      const jewel=float(1).sub(smoothstep(.10,.23,childShape));
      const jewelRim=ink(childShape.sub(.16),.012).mul(.18);
      const neonRim=mix(vec3(.56,.015,.72),spectral.zxy,.3);
      const neonGem=mix(vec3(.025,.58,.012),spectral.yzx,.35);
      light.addAssign(neonRim.mul(engraving.add(jewelRim))
        .add(neonGem.mul(jewel).mul(.19).mul(finish)).mul(childFeather).mul(detailGain));
    });
    light.assign(light.min(vec3(.95)));
  });
  return light;
});

export function visionPattern(point,clock,{amount=float(1),detail=float(1),scale=.32,form=defaultForm()}={}){
  return pattern(point.mul(scale),clock,amount,detail,form,float(0));
}

// Height is smooth and inexpensive: no color palette, line derivatives or
// additional full pattern samples. Caller applies its existing normal and fade.
export function visionRelief(point,clock,{amount=float(1),detail=float(1),scale=.32,form=defaultForm()}={}){
  return relief(point.mul(scale),clock,amount,detail,form);
}

// Metre-scale triangular pavement: a shared height/color field keeps lit
// bevels and pigment registered. Broad cells survive the seated grazing angle.
const pavement=Fn(([point,clock,amount,form])=>{
  const result=vec4(0).toVar();
  If(amount.greaterThan(.001),()=>{
    const p=point.mul(.42).toVar();
    const grid=vec2(p.x.add(p.y.mul(.5)),p.y.mul(.8660254));
    const cell=fract(grid).toVar();
    const tri=cell.x.add(cell.y).greaterThan(1).select(vec2(1).sub(cell),cell).toVar();
    const edge=tri.x.min(tri.y).min(float(1).sub(tri.x).sub(tri.y).mul(.7071)).toVar();
    const aa=fwidth(edge).max(.004);
    const bevel=smoothstep(.015,.065,edge).mul(float(1).sub(smoothstep(.08,.15,edge))).toVar();
    const seam=float(1).sub(smoothstep(float(.025),aa.add(.06),edge));
    const inset=smoothstep(.095,.18,edge).toVar();
    const phase=sin(clock.mul(.045)).mul(.5).add(.5);
    const rim=mix(vec3(.62,.012,.40),vec3(.42,.09,.014),phase);
    const enamel=mix(vec3(.015,.16,.065),vec3(.012,.075,.12),phase);
    const body=enamel.mul(inset.mul(.8).add(.22)).add(rim.mul(bevel.mul(.65)))
      .add(vec3(.20,.005,.15).mul(seam).mul(.18));
    result.assign(vec4(body,float(.08).add(bevel.mul(.48)).sub(inset.mul(.055))));
  });
  return result;
});

export function visionPavement(point,clock,amount,form=defaultForm()){
  return pavement(point,clock,amount,form);
}

const vault=Fn(([direction,clock,amount,detail,form,passage])=>{
  const light=vec3(0).toVar();
  If(amount.greaterThan(.001),()=>{
    const d=direction.normalize().toVar();
    const axis=d.y.mul(.5).sub(d.z.mul(.8660254));
    const p=vec2(d.x,d.y.mul(.8660254).add(d.z.mul(.5))).div(axis.add(1).max(.14)).toVar();
    const radius=p.length().max(.004).toVar(),angle=atan(p.y,p.x).toVar();
    const angularRadius=p.x.abs().max(p.y.abs()).mul(1.18);
    const hexagonalRadius=p.x.abs().mul(.8660254).add(p.y.abs().mul(.5)).max(p.y.abs()).mul(1.1);
    const chamberRadius=mix(angularRadius,hexagonalRadius,smoothstep(.52,.95,form.x));
    const organic=passage.y,neon=passage.z;
    const architecture=mix(radius,chamberRadius,form.y.mul(.88).mul(float(1).sub(organic.mul(.7))));
    const depth=architecture.mul(visionBreath(clock).sub(.5).mul(form.y).mul(.1).add(1)).add(.10).log().mul(5.5)
      .sub(clock.mul(.12).mul(form.y.mul(.55).add(.45))).toVar();
    // Integer harmonics remain periodic through the entire passage blend.
    // Interpolating the frequency itself made a cut at atan's +/- pi wrap.
    const hinge=mix(sin(angle.mul(6).add(depth.mul(.32))),sin(angle.mul(9).add(depth.mul(.32))),organic)
      .mul(form.y).mul(organic.mul(.6).add(.35));
    const portalPhase=depth.add(hinge).mul(3).toVar();
    const portals=ink(sin(portalPhase),.035);
    const ribs=ink(sin(angle.mul(12).add(depth.mul(form.y.mul(.6)))),.045).mul(.5);
    // Logarithmic coordinates continue to supply an illusion of recesses on
    // the existing sphere. Their round/rectilinear profile unfolds with form.
    const chamberUV=vec2(cos(angle).mul(3.8).add(sin(angle)),
      depth.mul(form.x.mul(.40).add(.55)));
    // The seated view usually looks beside the vault axis. Keep its peripheral
    // chambers richly tiled as well as the rapidly receding central rings.
    const field=pattern(chamberUV.mul(mix(float(.85),float(1.35),form.x)),clock,amount,detail,form,float(1));
    const spectrum=prism(depth.mul(.65).sub(clock.mul(.035)));
    const copper=mix(vec3(.47,.055,.009),vec3(.014,.25,.20),sin(angle.mul(7).add(depth)).mul(.5).add(.5));
    const electric=mix(vec3(.55,.005,.48),vec3(.025,.43,.012),sin(portalPhase.mul(1.7)).mul(.5).add(.5));
    const color=mix(spectrum,copper,organic.mul(.85)).mix(electric,neon.mul(.88));
    const arch=sin(portalPhase).mul(.5).add(.5).toVar();
    const bevel=arch.pow(10);
    // Virtual bevel lighting gives the sky recesses a shaded body. The vault
    // remains on a sphere; nearby facade ribs provide actual parallax.
    const facing=cos(portalPhase).mul(.5).add(.5);
    const cavity=float(1).sub(smoothstep(.12,.4,arch));
    const enamel=mix(color,vec3(.44,.026,.008),smoothstep(.64,.96,form.x).mul(.64));
    const body=enamel.mul(facing.mul(.65).add(.12)).mul(smoothstep(.20,.65,arch))
      .mul(form.w).mul(.24);
    const bronze=mix(vec3(.34,.12,.012),color.mul(.6),form.x).mul(bevel).mul(form.w).mul(.32);
    const core=smoothstep(.025,.15,radius);
    const cathedralField=vec3(field.r.mul(.95).add(field.g.mul(.22)),
      field.g.mul(.60).add(field.r.mul(.10)),field.b.mul(.35));
    const organicField=vec3(field.r.mul(.58).add(field.b.mul(.07)),
      field.g.mul(.5).add(field.b.mul(.17)),field.g.mul(.37).add(field.b.mul(.12)));
    const neonField=vec3(field.r.mul(.95).add(field.b.mul(.25)),field.g.mul(.85),
      field.b.mul(.8).add(field.r.mul(.27)));
    const passageField=cathedralField.mul(passage.x).add(organicField.mul(organic)).add(neonField.mul(neon));
    light.assign(passageField.mul(1.08).mul(float(1).sub(cavity.mul(.62)))
      .add(color.mul(portals.mul(.16).add(ribs.mul(.06))))
      .add(body).add(bronze).mul(core).add(vec3(.002,.0005,.006)));
    light.assign(light.min(vec3(.95)));
  });
  return light;
});

export function visionVault(direction,clock,amount,detail,form=defaultForm(),passage=vec3(1,0,0)){
  return vault(direction,clock,amount,detail,form,passage);
}
