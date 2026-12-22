import {Fn,If,abs,cos,float,fract,materialColor,mix,positionView,sin,smoothstep,vec3} from 'three/tsl';

// Use the same route-space point as Echo City so joints do not slide under
// steering, in the mirror, or as the scenery batch swaps to a different LOD.
export function finishCoastConcrete(road,point){
  if(!road.isJourney||!point)return;
  const covered=road.layout.segments.find(s=>s.id==='highway').samples.filter(p=>p.covered);
  if(!covered.length)return;
  const start=covered[0],end=covered.at(-1);
  const station=point.z.negate().add(start.z);
  const height=point.y.sub(mix(start.y,end.y,smoothstep(0,60,station)));
  const near=smoothstep(36,92,positionView.length()).oneMinus();
  const tunnel=smoothstep(-6,0,station).mul(smoothstep(start.z-end.z+3,start.z-end.z+9,station).oneMinus())
    .mul(smoothstep(24,34,abs(point.x.sub(7))).oneMinus()).mul(near);
  const applied=new Set();
  road.city.traverse(mesh=>{
    const mat=mesh.material;
    if(!mat?.isNodeMaterial||!mat.name?.startsWith('MC_Salt-weathered concrete')||applied.has(mat))return;
    applied.add(mat);
    const previous=mat.colorNode||materialColor;
    // Expansion joints, salt deposits, a ceramic service stripe, and the
    // shadow below each side panel. Fade fine seams before they shimmer.
    const seam=n=>smoothstep(.012,.049,abs(fract(n.add(.5)).sub(.5))).oneMinus();
    mat.colorNode=Fn(()=>{
      const tint=vec3(1).toVar();
      If(tunnel.greaterThan(.001),()=>{
        const u=station.div(1.5),v=height.mul(2);
        const joints=seam(u).max(seam(v)).mul(smoothstep(12,34,positionView.length()).oneMinus());
        const film=cos(u.mul(1.19)).mul(.045).add(sin(u.mul(4.7)).mul(.043)).add(.84);
        const panels=film.mul(seam(u.mul(.25)).mul(.21).oneMinus()).mul(joints.mul(.52).oneMinus());
        const stripe=smoothstep(.12,.16,abs(height.sub(1.55))).oneMinus()
          .add(smoothstep(.025,.054,abs(height.sub(1.83))).oneMinus());
        const siding=mix(vec3(.55,.49,.41),vec3(1.1,.37,.075),stripe);
        const paint=mix(vec3(.22,.22,.25),siding,smoothstep(.6,1.14,height));
        const ceiling=smoothstep(5.42,5.94,height);
        tint.assign(mix(vec3(1),mix(paint,vec3(.24,.235,.22),ceiling).mul(panels),tunnel));
      });
      return previous.rgb.mul(tint);
    })();
    // Keep the dynamic treatment readable, including the DMT surface graph.
    if(mat.emissiveNode)mat.emissiveNode=mat.emissiveNode.mul(float(1).sub(tunnel.mul(.67)));
  });
}
