import {Fn,float,vec2,vec3,sin,cos,mix,smoothstep,texture} from 'three/tsl';

// One strip carries its own soft halo. History rows supply actual afterimages;
// no feedback renderer or camera-facing billboard is involved.
export function spectralRibbonPosition({coord,trace,signal,head,rows,clock,energy,vision,form,fold}){
  return Fn(()=>{
    const u=coord.x,side=coord.y,age=trace.x,strand=trace.y,seed=trace.z;
    const uv=vec2(u.mul(signal.image.width-1).add(.5).div(signal.image.width),
      head.sub(age).add(rows).mod(rows).add(.5).div(rows));
    const audio=texture(signal,uv).rg;
    const wave=audio.r.sub(128/255).mul(255/127);
    const t=clock.sub(age.mul(.045)),angle=u.mul(Math.PI*2).sub(Math.PI/2);
    const ends=sin(u.mul(Math.PI)).max(0).pow(.5);
    const phase=u.mul(Math.PI*3).add(t.mul(.18)).add(strand.mul(Math.PI)).add(seed);
    const opening=fold.mul(smoothstep(.08,.75,vision).mul(form.y.mul(.35).add(.82))
      .add(energy.y.mul(.18)).add(.10)).clamp(0,.97);
    const radius=sin(angle.mul(5).add(t.mul(.08))).mul(.18).add(1)
      .mul(energy.x.mul(.55).add(2.7)).mul(strand.mul(.14).add(1));
    const line=vec3(u.sub(.5).mul(trace.w),
      sin(u.mul(Math.PI)).mul(1.05).add(5.1).add(sin(phase).mul(.55)),
      cos(phase).mul(1.6));
    const flower=vec3(sin(angle).mul(radius),cos(angle).mul(radius).add(7),
      sin(angle.mul(3).add(t.mul(.09))).mul(1.3));
    const center=mix(line,flower,opening).toVar();
    center.y.addAssign(wave.mul(.8).add(audio.g.mul(sin(phase)).mul(.8)).mul(ends));
    const braid=strand.mul(2).sub(1).mul(energy.y.mul(.45).add(.28)).mul(ends);
    center.y.addAssign(cos(phase).mul(braid));
    center.z.addAssign(sin(phase).mul(braid).add(age.mul(.20)));
    const twist=angle.mul(2).add(t.mul(.24)).add(strand.mul(1.8)).add(form.y.mul(.5));
    const width=audio.g.mul(.40).add(energy.x.mul(.22)).add(.34).mul(ends).mul(side);
    return center.add(vec3(0,cos(twist).mul(width),sin(twist).mul(width)));
  })();
}

export function spectralRibbonLight({coord,trace,clock,energy,vision,form}){
  const u=coord.x,across=coord.y.abs(),age=trace.x;
  const phase=u.mul(6.3).add(trace.y.mul(.7)).add(clock.mul(.035));
  const hue=sin(phase).mul(.5).add(.5);
  const jewel=mix(vec3(.025,.66,.74),vec3(.58,.055,.86),hue);
  const palette=mix(jewel,vec3(1,.30,.055),vision.clamp().mul(sin(phase.mul(.6)).mul(.3).add(.35)));
  const core=float(1).sub(smoothstep(.015,.13,across));
  const silk=float(1).sub(across).max(0).pow(2);
  const threads=float(1).sub(smoothstep(.025,.13,across.sub(.57).abs()));
  const ends=smoothstep(0,.045,u).mul(float(1).sub(smoothstep(.955,1,u)));
  const persistence=age.mul(-.58).exp().mul(mix(float(1),float(.38),smoothstep(0,.5,age)));
  const weave=sin(coord.y.mul(21).add(u.mul(47)).sub(clock.mul(.25))).mul(.5).add(.5).pow(3);
  return {
    color:palette.mul(energy.x.mul(.5).add(energy.z.mul(threads).mul(.3)).add(.7))
      .mul(core.mul(.45).add(.75)).mul(vision.mul(form.w).mul(.3).add(1)),
    opacity:core.mul(.48).add(silk.mul(.30)).add(threads.mul(.12)).add(weave.mul(silk).mul(.10)).mul(ends).mul(persistence),
  };
}
