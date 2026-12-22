import {Vector3} from 'three/webgpu';
import {
  Fn, If, abs, atan, cos, mat3, mix, modelViewMatrix, positionLocal, reflect,
  sin, smoothstep, time, uniform, varying, vec2, vec3,
} from 'three/tsl';

// All Yokohama water meshes store their vertices in geographic metres, in
// the same frame as the wheel. A per-eye ray keeps the lights in place when
// the driver changes heading, looks over the railing or moves in the headset.
export function bindClockReflection(waterMaterial, wheel, radius, waterNormal) {
  const center = vec3(wheel.position.x, wheel.position.y, wheel.position.z);
  const axis = (x, y, z) => {
    const v = new Vector3(x, y, z).applyQuaternion(wheel.quaternion);
    return vec3(v.x, v.y, v.z);
  };
  const right = axis(1, 0, 0), up = axis(0, 1, 0), normal = axis(0, 0, 1);
  // The route frame has rotation and translation only. For a rigid model-view
  // matrix [R,t], the local eye position is -transpose(R)*t.
  const eye = varying(mat3(modelViewMatrix).transpose().mul(modelViewMatrix[3].xyz).negate());
  const strength = uniform(1);
  waterMaterial.userData.clockReflectionStrength = strength;

  const reflection = Fn(() => {
    const light = vec3(0).toVar();
    const toWheel = center.sub(positionLocal).toVar();
    const range = toWheel.xz.length();
    const viewDistance = eye.xz.sub(center.xz).length();
    const fade = smoothstep(230, 310, range).oneMinus()
      .mul(smoothstep(340, 460, viewDistance).oneMinus()).mul(strength);
    If(fade.greaterThan(.001).and(eye.y.greaterThan(positionLocal.y)), () => {
      const p = positionLocal.xz;
      const swell = waterNormal ? waterNormal.z.mul(14) : sin(p.dot(vec2(.22, .61)).add(time.mul(.85)));
      const chop = waterNormal ? waterNormal.x.mul(16) : sin(p.dot(vec2(.91, -.35)).sub(time.mul(1.18)).add(swell.mul(.7)));
      const windNormal = waterNormal ?? vec3(chop.mul(.040), 1, swell.mul(.058).add(chop.mul(.018))).normalize();
      const incident = positionLocal.sub(eye).normalize();
      const ray = reflect(incident, windNormal);
      // Water between the two spans mostly sees the lower arc at grazing
      // incidence. Integrate the rim and bright spokes over a distribution of
      // wave slopes, including the dim tail beyond the ideal reflected rim.
      const aqua = vec3(.11, .68, .88), amber = vec3(1.0, .55, .19);
      const crest = sin(p.dot(vec2(.54, 2.25)).add(swell.mul(2.3)).sub(time.mul(1.37)));
      const smallerCrest = sin(p.dot(vec2(.19, 4.81)).sub(chop.mul(1.75)).add(time.mul(2.12)));
      const streaks = smoothstep(.39, .94, crest.add(smallerCrest.mul(.37))).mul(.90).add(.10);
      function sector(x, y) {
        const toLight = toWheel.add(right.mul(radius*x)).add(up.mul(radius*y)).normalize();
        const half = toLight.sub(incident);
        // This ratio is the slope of the facet that would send this source
        // to the current eye. Matching slopes contribute a long glint.
        const slope = half.xz.div(half.y.max(.035)).sub(windNormal.xz.div(windNormal.y));
        const scale = slope.dot(slope).mul(7).add(1);
        return scale.mul(scale).reciprocal();
      }
      // An oblique view compresses the rim and directly exposes one side's LEDs.
      const sides = sector(.7071,-.7071).add(sector(-.7071,-.7071));
      const bottom = sector(0,-1);
      const petals = sector(.94,-.34).add(sector(-.94,-.34));
      const rose = vec3(1.1,.04,.34);
      const hue = sin(time.mul(.42).add(swell.mul(.4))).mul(.28).add(.36);
      const scattered = aqua.mul(sides.mul(.53)).add(mix(aqua, amber, .44).mul(bottom.mul(.70)))
        .add(mix(aqua,rose,hue).mul(petals.mul(.72)));
      light.assign(scattered.mul(streaks).mul(fade));
      const side = ray.dot(normal).toVar();
      const planeDistance = toWheel.dot(normal);
      If(side.mul(planeDistance).greaterThan(0).and(abs(side).greaterThan(.07)), () => {
        // Intersect the reflected ray with the luminous wheel's actual plane.
        const t = planeDistance.div(side);
        const atWheel = ray.mul(t).sub(toWheel);
        const hit = vec2(atWheel.dot(right), atWheel.dot(up)).toVar();
        const radial = hit.length();
        const rimDistance = abs(radial.sub(radius));
        const rim = smoothstep(.55, 2.4, rimDistance).oneMinus();
        // A rough surface reflects a range of angles per pixel, so the lowest
        // rim lights also make broader glints visible beyond the near parapet.
        const spread = t.mul(.049).add(4).clamp(5, 15);
        const skirt = smoothstep(1, spread, rimDistance).oneMinus();
        const angle = atan(hit.x, hit.y);
        const moving = angle.sub(time.mul(2*Math.PI/900));
        const cabin = smoothstep(.35, .93, cos(moving.mul(60)));
        const warm = smoothstep(-.55, .55, cos(moving.mul(20)).negate());
        const lamps = mix(aqua, amber, cabin.mul(warm));
        const glint = smoothstep(-.7, .8, sin(p.dot(vec2(.31, 2.83)).add(chop).sub(time.mul(1.65))));
        const band = rim.mul(.42).add(skirt.mul(glint.mul(.80).add(.12)));
        const axle = smoothstep(1.3, spread.mul(.8), radial).oneMinus();
        light.addAssign(lamps.mul(band).add(amber.mul(axle).mul(glint)).mul(fade));
      });
    });
    return light;
  })();
  waterMaterial.emissiveNode = waterMaterial.emissiveNode
    ? waterMaterial.emissiveNode.add(reflection)
    : reflection;
  return strength;
}
