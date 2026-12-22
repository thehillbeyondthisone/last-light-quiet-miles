import {Fn,If,cos,float,mix,positionLocal,sin,smoothstep,uniform,vec3} from 'three/tsl';

// Diffraction bands on the existing sky dome. No screen texture, view offset
// or second sky. Using the direction keeps the field continuous at the seam.
export function bindNightSky(material,{fine=true}={}){
  if(!material?.colorNode)return null;
  const original=material.colorNode,clock=uniform(0),prism=uniform(0),air=uniform(0);
  const tide=uniform(0),aperture=uniform(0),warm=uniform(0);
  material.colorNode=Fn(()=>{
    const ray=positionLocal.normalize();
    const edge=smoothstep(.0,.38,ray.y.abs()).oneMinus();
    const horizon=mix(vec3(.005,.045,.083),vec3(.094,.028,.009),warm);
    const light=original.rgb.mul(aperture.add(1)).add(horizon.mul(edge).mul(air)).toVar();
    If(prism.greaterThan(.0005),()=>{
      const t=clock.mul(.34),axis=ray.x.mul(9).add(ray.z.mul(6));
      const bend=sin(axis.add(t)).mul(.63).add(sin(ray.z.mul(17).sub(t)).mul(.37));
      const y=ray.y.mul(39).add(bend.mul(tide.mul(2.1).add(3.7)));
      const weave=cos(axis.mul(1.7).sub(y.mul(.31)).add(t.mul(.71)));
      const phase=y.add(weave.mul(1.45)).sub(t);
      const glow=sin(phase).mul(.5).add(.5);
      const silk=fine?smoothstep(.69,1,cos(phase.mul(5).add(weave.mul(6)))).mul(.34):float(0);
      const pigment=cos(vec3(.15,2.5,4.4).add(phase.mul(.32)).add(t)).mul(.5).add(.5);
      const strength=glow.pow(3).add(silk).mul(prism).mul(smoothstep(-.04,.09,ray.y));
      light.addAssign(pigment.mul(vec3(.13,.11,.19)).mul(strength));
    });
    return light;
  })();
  return (mix,directed)=>{
    clock.value=mix.clock;tide.value=mix.pulse;
    prism.value=mix.lsd;
    warm.value=Math.min(1,mix.cannabis+mix.afterglow*.48+mix.runout*.45);
    air.value=.18*mix.phrase+.32*mix.bay+.38*mix.afterglow+.55*mix.cannabis;
    aperture.value=directed?mix.exit*.74+mix.bay*.36-mix.runout*.28:mix.exit*.29;
  };
}
