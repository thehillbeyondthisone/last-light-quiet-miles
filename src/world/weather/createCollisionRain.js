import * as THREE from 'three/webgpu';
import {
  Fn, If, billboarding, cameraFar, cameraNear, cameraProjectionMatrix, cameraViewport,
  cameraViewMatrix, float, floor, fract, hash, instancedArray, instanceIndex,
  mix, perspectiveDepthToViewZ, positionGeometry, screenUV, sin, texture,
  uniform, uint, uv, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';
import {performanceProfile} from '../../platform/performanceProfile.js';

// Layers 1/2 belong to the XR eyes. Water must be visible in both.
export const RAIN_LAYER = 4;
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;

export async function createCollisionRain({
  scene, renderer, collisionHeight, camera = null,
  count = performanceProfile.collisionRainCount ?? 5000,
  rainArea = {width: 60, height: 60}, splashTexture = null,
  spawnHeight = 28,
  useDedicatedPass = false,
} = {}) {
  const activeCount = Math.min(Math.max(500, Math.round(count)), 5000);
  const rainHeight = Math.max(4, finite(spawnHeight, 28));
  const params = {
    enabled: true, count: activeCount, opacity: .38, intensity: .75,
    splashOpacity: .24, splashSpeed: 3.4, fallSpeed: .13,
    splashSize: 1, splashStartScale: .3, splashEndScale: 1.3,
    rainAreaWidth: rainArea.width, rainAreaHeight: rainArea.height,
    cameraForwardOffset: Math.min(15, rainArea.height * .22),
  };
  const group = new THREE.Group();
  group.name = 'CollisionRain / velocity streaks and impact water';
  group.userData.collisionHeightIgnore = true;
  scene.add(group);
  const uCameraPos = uniform(new THREE.Vector3()), uCameraDir = uniform(new THREE.Vector3());
  const uOpacity = uniform(params.opacity), uIntensity = uniform(params.intensity);
  const uSplashOpacity = uniform(params.splashOpacity), uSplashSpeed = uniform(params.splashSpeed);
  const uFallSpeed = uniform(params.fallSpeed), uDelta = uniform(0), uTime = uniform(0);
  const uSplashSize = uniform(params.splashSize), uSplashStartScale = uniform(params.splashStartScale);
  const uSplashEndScale = uniform(params.splashEndScale);
  const uWidth = uniform(params.rainAreaWidth), uDepth = uniform(params.rainAreaHeight);
  const uForward = uniform(params.cameraForwardOffset), uWind = uniform(new THREE.Vector2());
  const uSurfaceVelocity = uniform(new THREE.Vector2());
  const uCameraVelocity = uniform(new THREE.Vector3());
  const uShutter = uniform(performanceProfile.rainShutterSeconds ?? 1 / 65);
  const positionBuffer = instancedArray(activeCount, 'vec3');
  const velocityBuffer = instancedArray(activeCount, 'vec3');
  // Pack impact age into W: WebGL2's transform-feedback fallback guarantees
  // four separate outputs, so five storage buffers silently lose the compute.
  const splashPositionBuffer = instancedArray(activeCount, 'vec4');
  const splashNormalBuffer = instancedArray(activeCount, 'vec3');
  // A stable distribution: many small drops, occasional heavy drops. Speeds
  // are meters/second internally; the public fallSpeed retains its 60 Hz units.
  const dropSize = hash(instanceIndex.add(uint(9143))).pow(2);
  const fallVelocity = uFallSpeed.mul(-60).mul(dropSize.mul(.56).add(.65));
  const center = uCameraPos.add(uCameraDir.mul(uForward));
  const computeInit = Fn(() => {
    const p = positionBuffer.element(instanceIndex);
    p.assign(vec3(hash(instanceIndex).sub(.5).mul(uWidth).add(center.x),
      hash(instanceIndex.add(uint(77))).mul(rainHeight).add(uCameraPos.y).sub(2),
      hash(instanceIndex.add(uint(123))).sub(.5).mul(uDepth).add(center.z)));
    velocityBuffer.element(instanceIndex).assign(vec3(0, fallVelocity, 0));
    splashPositionBuffer.element(instanceIndex).assign(vec4(0, -1000, 0, 10));
    splashNormalBuffer.element(instanceIndex).assign(vec3(0, 1, 0));
  })().compute(activeCount);
  const texelX = (collisionHeight.collision?.width ?? 100) / collisionHeight.renderTarget.width;
  const texelZ = (collisionHeight.collision?.height ?? 100) / collisionHeight.renderTarget.height;
  const computeParticles = Fn(() => {
    const p = positionBuffer.element(instanceIndex), v = velocityBuffer.element(instanceIndex);
    const age = splashPositionBuffer.element(instanceIndex).w;
    age.assign(age.add(uDelta).min(10));
    splashPositionBuffer.element(instanceIndex).xz.addAssign(uSurfaceVelocity.mul(uDelta));
    const previous = p.toVar();
    // Gusts travel as broad coherent sheets. A little size-dependent slip
    // remains, but neighbouring drops no longer twitch in unrelated directions.
    const airWind = uWind.sub(uSurfaceVelocity);
    const gust = sin(p.z.mul(.16).add(p.x.mul(.07)).sub(uTime.mul(.57)))
      .mul(sin(p.x.mul(.23).add(p.y.mul(.04)).add(uTime.mul(.21))));
    const flutter = sin(uTime.mul(2.1).add(p.y.mul(.25)).add(hash(instanceIndex).mul(6.28))).mul(.035);
    const gustStrength = airWind.length().mul(.13).add(.24).min(1.1);
    const response = uDelta.mul(dropSize.oneMinus().mul(2).add(1.5)).min(1);
    v.x.assign(mix(v.x, airWind.x.add(gust.mul(gustStrength)).add(flutter), response));
    v.z.assign(mix(v.z, airWind.y.add(gust.mul(gustStrength).mul(.45)), response));
    v.y.assign(fallVelocity);
    // The road and rain live in a moving car-relative frame. Vehicle motion
    // applies immediately; only the physical air wind has aerodynamic inertia.
    p.addAssign(v.add(vec3(uSurfaceVelocity.x,0,uSurfaceVelocity.y)).mul(uDelta));
    const dx = p.x.sub(center.x), dz = p.z.sub(center.z);
    const wrapped = dx.abs().greaterThan(uWidth.mul(.5)).or(dz.abs().greaterThan(uDepth.mul(.5))).toVar();
    p.x.assign(fract(dx.div(uWidth).add(.5)).sub(.5).mul(uWidth).add(center.x));
    p.z.assign(fract(dz.div(uDepth).add(.5)).sub(.5).mul(uDepth).add(center.z));
    const hit = texture(collisionHeight.renderTarget.texture, collisionHeight.getUV(p)).toVar();
    // One swept midpoint sample reduces tunnelling through narrow roofs when
    // the car adds a large horizontal relative velocity.
    const middle = previous.add(p).mul(.5).toVar();
    const middleHit = texture(collisionHeight.renderTarget.texture, collisionHeight.getUV(middle)).toVar();
    If(wrapped.not().and(middle.y.lessThan(middleHit.y)).and(previous.y.greaterThan(middleHit.y)), () => {
      p.x.assign(middle.x); p.z.assign(middle.z); hit.assign(middleHit);
    });
    const floorY = hit.y.add(.012);
    If(p.y.lessThanEqual(floorY), () => {
      // Only a real crossing creates an impact. A drop initialized inside a
      // roof, or wrapped to another column, must silently respawn above it.
      If(previous.y.greaterThan(floorY).and(wrapped.not()).and(hit.a.greaterThan(.5)), () => {
        splashPositionBuffer.element(instanceIndex).xyz.assign(vec3(p.x, floorY, p.z));
        age.assign(0);
        const hx = texture(collisionHeight.renderTarget.texture, collisionHeight.getUV(p.add(vec3(texelX, 0, 0)))).y.sub(hit.y);
        const hz = texture(collisionHeight.renderTarget.texture, collisionHeight.getUV(p.add(vec3(0, 0, texelZ)))).y.sub(hit.y);
        const sx = mix(hx, 0, hx.abs().greaterThan(.7).toFloat());
        const sz = mix(hz, 0, hz.abs().greaterThan(.7).toFloat());
        splashNormalBuffer.element(instanceIndex).assign(vec3(sx.div(-texelX), 1, sz.div(-texelZ)).normalize());
      });
      const seed = float(instanceIndex).add(uTime.mul(977));
      p.x.assign(hash(seed.add(11.1)).sub(.5).mul(uWidth).add(center.x));
      p.z.assign(hash(seed.add(44.4)).sub(.5).mul(uDepth).add(center.z));
      const roof = texture(collisionHeight.renderTarget.texture, collisionHeight.getUV(p)).y;
      p.y.assign(hash(seed.add(77.7)).mul(rainHeight * 3 / 7).add(uCameraPos.y).add(rainHeight * 4 / 7).max(roof.add(1)));
    });
    const impact = splashPositionBuffer.element(instanceIndex);
    If(impact.x.sub(center.x).abs().greaterThan(uWidth.mul(.5))
      .or(impact.z.sub(center.z).abs().greaterThan(uDepth.mul(.5))), () => age.assign(10));
  })().compute(activeCount);

  const lights = [];
  scene.traverse(object => {
    if ((object.isPointLight || object.isSpotLight) && object.distance > 5) lights.push(object);
  });
  const lightSlots = Array.from({length: Math.min(4, performanceProfile.rainLightCount ?? 4)}, () => ({
    position: uniform(new THREE.Vector3()), energy: uniform(new THREE.Vector3()),
    direction: uniform(new THREE.Vector3(0, -1, 0)), cone: uniform(new THREE.Vector2(-1, -.99)), range: uniform(1),
  }));
  const lightPosition = new THREE.Vector3(), targetPosition = new THREE.Vector3();
  let lightClock = 1;
  function updateLights(delta) {
    lightClock += delta;
    if (lightClock < 1 / (performanceProfile.rainLightUpdateHz ?? 10)) return;
    lightClock = 0;
    const nearby = lights.filter(light => light.visible && light.intensity > .001)
      .sort((a, b) => a.getWorldPosition(lightPosition).distanceToSquared(uCameraPos.value)
        - b.getWorldPosition(targetPosition).distanceToSquared(uCameraPos.value));
    lightSlots.forEach((slot, i) => {
      const light = nearby[i]; slot.energy.value.set(0, 0, 0);
      if (!light) return;
      light.getWorldPosition(slot.position.value);
      slot.energy.value.set(light.color.r, light.color.g, light.color.b).multiplyScalar(Math.min(4, light.intensity * .085));
      slot.range.value = light.distance;
      if (light.isSpotLight) {
        light.target.getWorldPosition(targetPosition);
        slot.direction.value.copy(targetPosition).sub(slot.position.value).normalize();
        slot.cone.value.set(Math.cos(light.angle), Math.cos(light.angle * (1 - light.penumbra)));
      } else slot.cone.value.set(-1, -.99);
    });
  }
  // A bounded light list catches actual headlight cones and sign colours.
  // This approximation adds no lighting render pass or scene texture.
  const waterLight = Fn(([worldPosition]) => {
    // Broad sky/sign light must remain readable after transparent blending and
    // half-resolution reconstruction. Local lamps still add coloured glints.
    const illumination = vec3(.32, .40, .50).toVar();
    for (const slot of lightSlots) {
      const fromLight = worldPosition.sub(slot.position), distance = fromLight.length();
      const cone = mix(fromLight.div(distance.max(.001)).dot(slot.direction).smoothstep(slot.cone.x, slot.cone.y),
        1,slot.cone.x.lessThan(-.5).toFloat());
      const attenuation = distance.div(slot.range).oneMinus().max(0).pow(2).div(distance.mul(distance).mul(.018).add(1));
      illumination.addAssign(slot.energy.mul(attenuation).mul(cone));
    }
    return illumination;
  });
  // Native storage buffers pad vec3 attributes to vec4. Select XYZ explicitly
  // so both backends produce the same vertex graph after buffer initialization.
  const rainPosition = positionBuffer.toAttribute().xyz, velocity = velocityBuffer.toAttribute().xyz;
  const relativeVelocity = velocity.add(vec3(uSurfaceVelocity.x,0,uSurfaceVelocity.y)).sub(uCameraVelocity);
  const presence = hash(instanceIndex.add(uint(1123))).lessThan(uIntensity).toFloat();
  const distance = rainPosition.sub(uCameraPos).length();
  const distanceFade = distance.smoothstep(.70, 1.9).mul(distance.smoothstep(20, 48).oneMinus());
  const rainSheets = Fn(([p]) => {
    const wave=sin(p.x.mul(.41).add(p.z.mul(.14)).sub(uTime.mul(.42)))
      .mul(sin(p.z.mul(.23).add(p.y.mul(.025)).add(uTime.mul(.19))));
    return wave.smoothstep(-.52,.55).mul(.78).add(.22);
  });
  const exposureJitter = hash(instanceIndex.add(uint(5519))).mul(.98).add(.52);
  const dropPhase = hash(instanceIndex.add(uint(7411))).mul(6.283);
  const viewPosition = cameraViewMatrix.mul(vec4(rainPosition,1));
  const projectedDiameter = dropSize.mul(.0075).add(.0018).mul(cameraProjectionMatrix[0][0])
    .mul(cameraViewport.z).div(viewPosition.z.abs().max(.05).mul(2));
  const opticalCoverage = projectedDiameter.div(.95).min(1).max(.30).sqrt();
  const rainUV = uv(), crossSection = rainUV.x.sub(.5).abs().mul(2);
  const filamentWidth = sin(rainUV.y.mul(11).add(dropPhase)).mul(.08).add(.72);
  const core = crossSection.div(filamentWidth).smoothstep(.04,.98).oneMinus().pow(1.7);
  const taper = rainUV.y.smoothstep(0,.045).mul(rainUV.y.oneMinus().smoothstep(0,.34));
  // Irregular caustic lobes make drops read as exposed water, not evenly lit
  // needles. The broad head/tail response differs for every drop size/phase.
  const lobeFrequency=hash(instanceIndex.add(uint(552))).mul(19).add(7);
  const lobe=sin(rainUV.y.mul(lobeFrequency).add(dropPhase)).mul(.5).add(.5).pow(7);
  const glint = lobe.mul(.70).add(rainUV.y.oneMinus().pow(5).mul(.35)).add(.55);
  const illumination = waterLight(rainPosition);
  const lightVisibility = illumination.dot(vec3(.2126,.7152,.0722)).smoothstep(.045,.72).mul(.45).add(.55);
  const rainFragmentDepth=varyingProperty('float','rainShutterViewDepth');
  const rainMaterial = new THREE.MeshBasicNodeMaterial();
  rainMaterial.name = 'Rain / projected exposure and light-catching water';
  rainMaterial.colorNode = illumination.mul(lobe.mul(1.8).add(1.45));
  rainMaterial.opacityNode = core.mul(taper).mul(glint).mul(uOpacity).mul(presence)
    .mul(distanceFade).mul(dropSize.mul(.60).add(.40)).mul(opticalCoverage)
    .mul(lightVisibility).mul(rainSheets(rainPosition));
  rainMaterial.vertexNode = Fn(() => {
    const view = cameraViewMatrix.mul(vec4(rainPosition, 1));
    const motion = cameraViewMatrix.mul(vec4(relativeVelocity, 0)).xyz;
    const past = view.xyz.sub(motion.mul(uShutter).mul(exposureJitter));
    const head = cameraProjectionMatrix.mul(view);
    const tailView=vec3(past.xy,past.z.min(cameraNear.negate().mul(1.02)));
    const tail = cameraProjectionMatrix.mul(vec4(tailView,1));
    // Project both ends before finding the perpendicular. Forward travel has a
    // perspective expansion component even when view-space velocity.x is zero.
    const pixels=cameraViewport.zw;
    const pixelMotion=tail.xy.div(tail.w.max(.001)).sub(head.xy.div(head.w.max(.001))).mul(pixels);
    const direction=pixelMotion.div(pixelMotion.length().max(.001));
    const width=projectedDiameter.max(.95).min(3.2);
    const clip=mix(head,tail,positionGeometry.y).toVar();
    clip.xy.addAssign(vec2(direction.y,direction.x.negate()).mul(positionGeometry.x).mul(width).mul(2).div(pixels).mul(clip.w));
    rainFragmentDepth.assign(mix(view.z.negate(),tailView.z.negate(),positionGeometry.y));
    return clip;
  })();
  Object.assign(rainMaterial, {depthWrite: false, depthTest: true, transparent: true, toneMapped: false, fog: false});
  const rainGeometry = new THREE.PlaneGeometry(1, 1); rainGeometry.translate(0, .5, 0);
  const rainParticles = new THREE.Mesh(rainGeometry, rainMaterial);
  rainParticles.name = 'Rain / varied falling drops'; rainParticles.count = activeCount; rainParticles.renderOrder = 12; group.add(rainParticles);

  const ownsSplash = !splashTexture;
  const splashSheet = splashTexture ?? await new THREE.TextureLoader().loadAsync('/textures/water-splash.webp');
  splashSheet.colorSpace = THREE.NoColorSpace;
  const splashState = splashPositionBuffer.toAttribute();
  const splashPosition = splashState.xyz, splashNormal = splashNormalBuffer.toAttribute().xyz;
  const age = splashState.w, life = age.mul(uSplashSpeed).clamp(0, 1);
  const frame = life.mul(4), frameA = floor(frame), frameB = frameA.add(1).min(4);
  const sheetUV = uv().mul(vec2(.2, 1));
  const sampleA = texture(splashSheet, sheetUV.add(vec2(frameA.div(5), 0)));
  const sampleB = texture(splashSheet, sheetUV.add(vec2(frameB.div(5), 0)));
  const splashScale = mix(uSplashStartScale, uSplashEndScale, life).mul(dropSize.mul(.7).add(.3)).mul(uSplashSize);
  const splashDistance = splashPosition.sub(uCameraPos).length().smoothstep(10, 30).oneMinus();
  const splashFade = life.oneMinus().pow(1.6).mul(life.smoothstep(0, .06)).mul(presence).mul(splashDistance);
  const splashMaterial = new THREE.MeshBasicNodeMaterial();
  splashMaterial.colorNode = waterLight(splashPosition).mul(1.2);
  // Atlas silhouettes live in luminance; their alpha channel is opaque.
  splashMaterial.opacityNode = mix(sampleA.r, sampleB.r, fract(frame)).mul(uSplashOpacity).mul(splashFade);
  splashMaterial.positionNode = positionGeometry.mul(splashScale);
  splashMaterial.vertexNode = billboarding({position: splashPosition, horizontal: true, vertical: true});
  Object.assign(splashMaterial, {depthWrite: false, depthTest: true, transparent: true, toneMapped: false, fog: false});
  const splashGeometry = new THREE.PlaneGeometry(.16, .13); splashGeometry.translate(0, .042, 0);
  const splashParticles = new THREE.Mesh(splashGeometry, splashMaterial);
  splashParticles.name = 'Rain / impact crowns'; splashParticles.count = activeCount; splashParticles.renderOrder = 11; group.add(splashParticles);

  const ringLife = age.mul(1.7).clamp(0, 1), radial = uv().sub(.5).length().mul(2);
  const ringMaterial = new THREE.MeshBasicNodeMaterial();
  ringMaterial.name = 'Rain / impact capillary rings'; ringMaterial.colorNode = waterLight(splashPosition).mul(1.25);
  ringMaterial.opacityNode = radial.sub(.76).abs().smoothstep(.025, .13).oneMinus()
    .mul(ringLife.oneMinus().pow(2)).mul(ringLife.smoothstep(0, .08))
    .mul(uSplashOpacity).mul(.7).mul(presence).mul(splashDistance);
  ringMaterial.vertexNode = Fn(() => {
    const tangent = splashNormal.cross(vec3(0, 0, 1)).normalize(), bitangent = splashNormal.cross(tangent);
    const radius = ringLife.mul(.29).add(.018).mul(dropSize.mul(.6).add(.4)).mul(uSplashSize);
    const p = splashPosition.add(splashNormal.mul(.007))
      .add(tangent.mul(positionGeometry.x).add(bitangent.mul(positionGeometry.y)).mul(radius));
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1));
  })();
  Object.assign(ringMaterial, {side: THREE.DoubleSide, depthWrite: false, depthTest: true, transparent: true, toneMapped: false, fog: false});
  const impactRings = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ringMaterial);
  impactRings.name = 'Rain / expanding surface rings'; impactRings.count = activeCount; impactRings.renderOrder = 10; group.add(impactRings);
  for (const mesh of [rainParticles, splashParticles, impactRings]) {
    mesh.frustumCulled = false; mesh.userData.collisionHeightIgnore = true; mesh.layers.set(RAIN_LAYER);
  }
  const cameraDirection = new THREE.Vector3();
  const previousCameraPosition = new THREE.Vector3(), measuredCameraVelocity = new THREE.Vector3();
  function syncCamera(activeCamera) {
    if (!activeCamera) return;
    activeCamera.getWorldPosition(uCameraPos.value); activeCamera.getWorldDirection(cameraDirection);
    cameraDirection.y = 0;
    if (cameraDirection.lengthSq() > .0001) cameraDirection.normalize();
    uCameraDir.value.copy(cameraDirection);
  }
  syncCamera(camera);previousCameraPosition.copy(uCameraPos.value); camera?.layers.enable(RAIN_LAYER); renderer.compute(computeInit);
  function update(delta, activeCamera) {
    group.visible = params.enabled;
    if (!params.enabled) return;
    syncCamera(activeCamera); uDelta.value = Math.max(0, Math.min(.05, finite(delta, 0)));
    measuredCameraVelocity.copy(uCameraPos.value).sub(previousCameraPosition);
    if(uDelta.value>0&&measuredCameraVelocity.lengthSq()<9)measuredCameraVelocity.divideScalar(uDelta.value);
    else measuredCameraVelocity.set(0,0,0);
    uCameraVelocity.value.copy(measuredCameraVelocity);previousCameraPosition.copy(uCameraPos.value);
    uTime.value += uDelta.value; updateLights(uDelta.value); renderer.compute(computeParticles);
  }
  const opacityGraphs = [rainMaterial, splashMaterial, ringMaterial].map(material => material.opacityNode);
  function setSceneDepth(depthNode) {
    if (!depthNode) return;
    const surfaceDistance = perspectiveDepthToViewZ(depthNode.sample(screenUV).r, cameraNear, cameraFar).negate();
    [rainMaterial, splashMaterial, ringMaterial].forEach((material, i) => {
      // Custom billboards need the real particle position, not the default
      // positionView of an uninstanced unit quad. This also works per XR eye.
      const p = i === 0 ? rainPosition : splashPosition;
      const particleDistance = i===0?rainFragmentDepth:cameraViewMatrix.mul(vec4(p, 1)).z.negate();
      material.opacityNode = opacityGraphs[i].mul(surfaceDistance.sub(particleDistance).smoothstep(.008, .12));
      material.needsUpdate = true;
    });
  }
  function setDropCount(value) {
    params.count = Math.max(0, Math.min(activeCount, Math.round(finite(value, activeCount))));
    for (const mesh of [rainParticles, splashParticles, impactRings]) mesh.count = params.count;
  }
  function setter(key, node, min = 0, max = 10) {
    return value => {params[key] = Math.max(min, Math.min(max, finite(value, params[key]))); node.value = params[key];};
  }
  return {
    positionAttribute: positionBuffer.value, velocityAttribute: velocityBuffer.value,
    splashPositionAttribute: splashPositionBuffer.value,
    group, rainParticles, splashParticles, impactRings, layer: RAIN_LAYER, useDedicatedPass, params, update,
    setEnabled(value) {params.enabled = Boolean(value); group.visible = params.enabled;},
    setWind(x, z) {uWind.value.set(finite(x, 0), finite(z, 0));}, setSceneDepth, setDropCount,
    setSurfaceVelocity(x, z) {uSurfaceVelocity.value.set(finite(x, 0), finite(z, 0));},
    setOpacity: setter('opacity', uOpacity, 0, 1), setIntensity: setter('intensity', uIntensity, 0, 1),
    setSplashOpacity: setter('splashOpacity', uSplashOpacity, 0, 1), setSplashSpeed: setter('splashSpeed', uSplashSpeed, .1, 20),
    setFallSpeed: setter('fallSpeed', uFallSpeed, .02, 1), setSplashSize: setter('splashSize', uSplashSize),
    setSplashStartScale: setter('splashStartScale', uSplashStartScale), setSplashEndScale: setter('splashEndScale', uSplashEndScale),
    setRainAreaWidth: setter('rainAreaWidth', uWidth, 4, 100), setRainAreaHeight: setter('rainAreaHeight', uDepth, 4, 100),
    diagnostics: () => ({model: 'perspective exposure / light sheets / impact-driven', capacity: activeCount, dropCount: params.count,
      fallSpeedMetersPerSecond: [params.fallSpeed * 60 * .65, params.fallSpeed * 60 * 1.21], shutterSeconds: uShutter.value,
      lightSlots: lightSlots.length, spawnHeight: rainHeight, impactDriven: true, surfaceRings: true, computePasses: 1, drawCalls: 3, distanceFade: [20, 48],
      projectedMotion:true,coherentSheets:true,lightDependentVisibility:true,frameVelocity:uSurfaceVelocity.value.toArray()}),
    dispose() {
      scene.remove(group);
      for (const object of [rainParticles, splashParticles, impactRings]) {object.geometry.dispose(); object.material.dispose();}
      computeInit.dispose(); computeParticles.dispose(); if (ownsSplash) splashSheet.dispose();
    },
  };
}
