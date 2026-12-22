import {Fn,If,float,vec2,vec3,vec4,sin,cos,mix,smoothstep,fwidth} from 'three/tsl';
import {visionBreath} from './visionPattern.js';
import {visionPassageClearance} from './visionPhase.js';

// Route-space coordinates give both eyes and reflections the same cells. This
// deliberately coarse field leaves dark intervals between the jewel contours.
export const visionAirField=Fn(([point,clock,amount,form])=>{
  const result=vec4(0,0,0,1).toVar();
  If(amount.greaterThan(0),()=>{
    const breath=visionBreath(clock);
    const p=point.mul(breath.sub(.5).mul(.07).add(.38)).toVar();
    const q=vec2(p.x.add(sin(p.z.mul(.7).sub(clock.mul(.09))).mul(.7)),
      p.y.add(p.z.mul(.31)).add(sin(p.x.mul(.6).add(clock.mul(.07))).mul(form.y))).toVar();
    const cell=q.add(vec2(sin(p.z.mul(.42)),cos(p.z.mul(.37))).mul(.25)).fract().sub(.5);
    const ridge=cell.x.abs().mul(.866).add(cell.y.mul(.5)).max(cell.y.negate());
    const band=sin(ridge.mul(27).sub(clock.mul(.16)).add(p.z.mul(.5))).toVar();
    const vein=float(1).sub(smoothstep(.035,fwidth(band).add(.18),band.abs()));
    const pockets=sin(p.x.add(sin(p.z))).mul(cos(p.y.sub(clock.mul(.055)))).mul(.5).add(.5);
    const color=mix(vec3(.75,.19,.035),vec3(.025,.58,.47),sin(p.z.mul(.5).add(clock.mul(.04))).mul(.5).add(.5));
    result.assign(vec4(color.mul(vein.mul(.8).add(.20)),
      pockets.mul(.55).add(vein.mul(.65)).mul(breath.mul(.18).add(.82))));
  });
  return result;
});

// The car is fixed at world origin; only the route moves. Transform its right
// vector into route space on the CPU, then bend geometry sideways on the GPU.
export const visionAirBend=Fn(([point,car,right,clock,amount])=>{
  const delta=point.sub(car),side=delta.dot(right);
  const proximity=float(1).sub(smoothstep(2,12,delta.length()));
  const push=side.div(side.mul(side).add(.36).sqrt()).mul(proximity).mul(2.4)
    .mul(visionBreath(clock).mul(.12).add(.94)).mul(amount.clamp());
  return point.add(right.mul(push));
});

export const visionAirClearance=(point,amount)=>mix(float(1),visionPassageClearance(point),amount.clamp());
