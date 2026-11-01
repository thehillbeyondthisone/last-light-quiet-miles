import {Fn,If,vec2,vec3,vec4,float,sin,cos,mix,smoothstep,texture} from 'three/tsl';

const windowMask=uv=>smoothstep(0,.12,uv.x).mul(float(1).sub(smoothstep(.88,1,uv.x)))
  .mul(smoothstep(0,.12,uv.y)).mul(float(1).sub(smoothstep(.88,1,uv.y)));

// Premultiplied pigment + extinction for the existing canopy draw. Projection
// belongs to the route's sky directions, never to screen UVs or head rotation.
// The bounded masks keep both crops away from the atlas seam and horizon.
export function skyArtwork({atlas,direction,heading,clock,amount,ready,reveal,clarity,flow}){
  return Fn(()=>{
    const result=vec4(0).toVar();
    If(amount.mul(ready).mul(reveal).greaterThan(.001),()=>{
      const source=direction.normalize(),c=cos(heading),s=sin(heading);
      const d=vec3(source.x.mul(c).sub(source.z.mul(s)),source.y,source.x.mul(s).add(source.z.mul(c)));
      const axis=d.y.mul(.642788).sub(d.z.mul(.766044));
      const p=vec2(d.x,d.y.mul(.766044).add(d.z.mul(.642788))).div(axis.add(1).max(.2)).toVar();
      const warp=vec2(sin(p.y.mul(7).add(flow.mul(2)).add(clock.mul(.025))),
        sin(p.x.mul(6).add(flow))).mul(float(1).sub(clarity.mul(.82))).mul(.018);
      const q=p.add(warp).toVar();
      const archUV=vec2(q.x.div(.85).add(.5),q.y.div(.68).add(.48)).toVar();
      const archRadius=vec2(archUV.x.sub(.5).div(.49),archUV.y.sub(.20).div(.78)).length();
      const archMask=windowMask(archUV).mul(smoothstep(.48,.70,archRadius))
        .mul(float(1).sub(smoothstep(.98,1.14,archRadius))).mul(smoothstep(.42,.62,archUV.y));
      const faceUV=vec2(q.x.add(.23).div(.30).add(.5),q.y.add(.04).div(.36).add(.5)).toVar();
      const faceRadius=faceUV.sub(vec2(.5,.51)).div(vec2(.47,.52)).length();
      const faceMask=windowMask(faceUV).mul(float(1).sub(smoothstep(.62,1.02,faceRadius)));
      // The same broad current bends the nebula and moves this foreground veil.
      // Even the clear moment leaves part of the face behind atmosphere.
      const mist=sin(p.x.mul(10).add(flow.mul(2)).sub(clock.mul(.035)))
        .add(cos(p.y.mul(13).sub(flow.mul(.7)).add(clock.mul(.022)))).mul(.25).add(.5).toVar();
      const veil=smoothstep(mix(float(.61),float(.12),clarity),mix(float(.91),float(.69),clarity),mist);
      const archAlpha=archMask.mul(reveal).mul(mix(float(.16),float(.78),clarity))
        .mul(veil.mul(.65).add(.35));
      const faceAlpha=faceMask.mul(smoothstep(.3,.9,reveal)).mul(mix(float(.06),float(.81),clarity)).mul(veil);
      // Clamp within each padded half. TextureLoader decodes the JPEG as sRGB;
      // texture nodes supply linear pigment, retaining the painting's shadows.
      const arch=texture(atlas,vec2(archUV.x.clamp(.006,.994).mul(.5),archUV.y.clamp(.006,.994))).rgb;
      const face=texture(atlas,vec2(faceUV.x.clamp(.006,.994).mul(.5).add(.5),faceUV.y.clamp(.006,.994))).rgb;
      const extinction=archAlpha.add(faceAlpha.mul(float(1).sub(archAlpha)));
      const pigment=arch.mul(archAlpha).mul(float(1).sub(faceAlpha)).add(face.mul(faceAlpha));
      // Color develops before fine detail. Both pigment and attenuation fade
      // together so off/return restores the exact ordinary canopy expression.
      const tint=vec3(.09,.012,.006).mul(archMask).mul(reveal).mul(float(1).sub(clarity)).mul(.09);
      result.assign(vec4(pigment.mul(.78).add(tint),extinction).mul(amount.clamp()).mul(ready));
    });
    return result;
  })();
}
