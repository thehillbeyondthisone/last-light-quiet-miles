import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
  cameraIndex,
  float,
  mix,
  sin,
  normalMap,
  positionWorld,
  rangeFogFactor,
  saturation,
  screenUV,
  texture,
  uniform,
  uv,
  vec4,
} from "three/tsl";
import { createRainRipples } from "../../tsl/rainRipples.js";
import { performanceProfile } from "../../platform/performanceProfile.js";
import { RAIN_LAYER } from "../weather/createCollisionRain.js";

const ALBEDO_PATH = "/textures/wet-puddles-albedo.jpg";
const ROUGHNESS_PATH = "/textures/wet-puddles-roughness.jpg";
const NORMAL_PATH = "/textures/wet-puddles-normal.jpg";

const _size = new THREE.Vector2();
const _normal = new THREE.Vector3();
const _view = new THREE.Vector3();
const _target = new THREE.Vector3();
const _lookAtPosition = new THREE.Vector3();
const _camWorldPos = new THREE.Vector3();
const _reflectorWorldPos = new THREE.Vector3();
const _rotationMatrix = new THREE.Matrix4();
const _reflectorPlane = new THREE.Plane();
const _clipPlane = new THREE.Vector4();
const _q = new THREE.Vector4();

/**
 * Wet reflective ground. Manual planar reflection (separate renderer.render)
 * avoids WebGPU TextureBinding|RenderAttachment from TSL reflector() inside
 * PassNode. Composes like webgpu_reflection (albedo + emissive reflection)
 * with normal UV warp from webgpu_reflection_roughness.
 */
export function createGround(scene, {
  size = 400,
  y = -5.4,
  uvRepeat = 14.9,
  fogNear = 0,
  fogFar = 51,
  roughnessScale = 0.55,
  reflectionStrength = 0.08,
  normalWarp = 0.035,
  rippleAmount = 1,
  rippleScale = 4.83,
  rippleSpeed = 3,
  rippleStrength = 0.08,
  rippleNormalStrength = 0.015,
  textures = {},
  projectiveReflection = false,
  stereoReflection = null,
  roadDetail = false,
  roadSurfaceAttributes = false,
  fadeSurface = true,
  roadSaturation = 1,
} = {}) {
  const textureLoader = new THREE.TextureLoader();

  const albedoMap = textures.albedo ?? textureLoader.load(ALBEDO_PATH);
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = textures.roughness ?? textureLoader.load(ROUGHNESS_PATH);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const normalMapTex = textures.normal ?? textureLoader.load(NORMAL_PATH);
  normalMapTex.wrapS = THREE.RepeatWrapping;
  normalMapTex.wrapT = THREE.RepeatWrapping;

  const renderTarget = new THREE.RenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
  });
  renderTarget.texture.name = "GroundPlanarReflection";
  renderTarget.texture.minFilter = THREE.LinearFilter;
  renderTarget.texture.magFilter = THREE.LinearFilter;
  renderTarget.texture.generateMipmaps = false;

  const mirrorCamera = new THREE.PerspectiveCamera();

  const uUvRepeat = uniform(uvRepeat);
  const uRoughnessScale = uniform(roughnessScale);
  const uReflectionStrength = uniform(reflectionStrength);
  const uReflectionEnabled = uniform(1);
  const uNormalWarp = uniform(normalWarp);
  const uFogNear = uniform(fogNear);
  const uFogFar = uniform(fogFar);
  const uTime = uniform(0);
  const uRippleAmount = uniform(rippleAmount);
  const uRippleScale = uniform(rippleScale);
  const uRippleSpeed = uniform(rippleSpeed);
  const uRippleStrength = uniform(rippleStrength);
  const uRippleNormalStrength = uniform(rippleNormalStrength);
  const uReflectionProjection = uniform(new THREE.Matrix4());
  const uStereoReflection = uniform(0);
  const uWetness = uniform(0.88);

  const getRipples = createRainRipples({ uTime, uRippleSpeed });

  // Shared tiling for albedo, roughness, and normal.
  const tiledUV = uv().mul(uUvRepeat);
  const roughness = texture(roughnessMap, tiledUV).r;
  const albedo = texture(albedoMap, tiledUV);
  const normalSample = texture(normalMapTex, tiledUV);
  // Broad standing water, repaired patches and drained tire tracks modulate the
  // existing PBR/planar surface. This is a material graph, not another pass.
  const surface = roadSurfaceAttributes ? attribute('surfaceUV', 'vec2') : tiledUV.mul(2.05);
  const broad = sin(surface.x.mul(.7).add(sin(surface.y.mul(.09)).mul(2.1)))
    .mul(sin(surface.y.mul(.31).add(surface.x.mul(.19)))).mul(.5).add(.5);
  const patchCell = surface.mul(.12).fract();
  const patch = patchCell.x.smoothstep(.06,.13).mul(patchCell.x.oneMinus().smoothstep(.06,.13))
    .mul(patchCell.y.smoothstep(.06,.12)).mul(patchCell.y.oneMinus().smoothstep(.10,.17));
  const wheelTrack = surface.x.abs().sub(.76).abs().smoothstep(.18,.48).oneMinus();
  const covered = roadSurfaceAttributes ? attribute('surfaceProfile','vec2').y : float(0);
  const localWet = uWetness.mul(mix(1,.32,covered));
  const pool = broad.smoothstep(.41,.8).mul(localWet).mul(wheelTrack.mul(.62).oneMinus());
  const roadRoughness = mix(.66,.09,pool).add(roughness.mul(.12)).add(patch.mul(.07)).min(.9);
  const surfaceRoughness = roadDetail ? roadRoughness : roughness.mul(uRoughnessScale);
  const rippleSample = getRipples(positionWorld.xz.mul(uRippleScale));
  // Capillary waves show in standing water. Rough drained asphalt and covered
  // road keep their texture instead of wobbling like a continuous swimming pool.
  const rippleSurface = roadDetail ? pool.smoothstep(.10, .62).mul(localWet).mul(mix(1, .08, covered)) : float(1);
  const rippleReflectionOffset = rippleSample.xy
    .mul(uRippleAmount)
    .mul(rippleSurface)
    .mul(uRippleStrength);
  const rippleNormalOffset = rippleSample.xy
    .mul(uRippleAmount)
    .mul(rippleSurface)
    .mul(uRippleNormalStrength);
  const perturbedNormalSample = vec4(
    normalSample.xy.add(rippleNormalOffset),
    normalSample.zw,
  );

  // Warp reflection UV by normal map and rain ripples.
  const normalOffset = normalSample.xy.mul(2).sub(1).mul(uNormalWarp);
  const reflectedClip = uReflectionProjection.mul(vec4(positionWorld, 1));
  // Clip-space Y points up; TSL texture UVs point down. TextureNode performs
  // the backend-specific render-target flip afterwards (including WebGL XR).
  // Without this conversion the projective path samples the sky on the road.
  const projectedUV = reflectedClip.xy.div(reflectedClip.w).mul(0.5).add(0.5).flipY();
  const reflectionUV = (projectiveReflection ? projectedUV : screenUV.flipX())
    .add(normalOffset)
    .add(rippleReflectionOffset);
  let reflectionTex = texture(renderTarget.texture, reflectionUV);
  if (stereoReflection) {
    const rightClip = stereoReflection.projection.mul(vec4(positionWorld, 1));
    const rightUV = rightClip.xy.div(rightClip.w).mul(0.5).add(0.5).flipY().add(normalOffset).add(rippleReflectionOffset);
    reflectionTex = mix(reflectionTex, texture(stereoReflection.texture, rightUV), float(cameraIndex).min(1).mul(uStereoReflection));
  }

  const material = new THREE.MeshStandardNodeMaterial();
  // Long drivable roads remain solid up to the scene fog. The original alley
  // ground still fades at its perimeter; reflection attenuation stays separate.
  material.transparent = fadeSurface;
  material.depthWrite = true;
  material.metalness = 0;
  material.roughnessNode = surfaceRoughness;
  material.normalNode = normalMap(perturbedNormalSample.xyz);
  material.colorNode = Fn(() => {
    const opacity = fadeSurface ? rangeFogFactor(uFogNear, uFogFar).oneMinus() : float(1);
    const pigment = roadDetail ? saturation(albedo.rgb, roadSaturation).mul(mix(.82,.48,pool)).mul(patch.mul(.12).oneMinus()) : albedo.rgb;
    return vec4(pigment, opacity);
  })();
  material.emissiveNode = Fn(() => {
    const wetness = roadDetail ? pool.mul(.78).add(localWet.mul(.10)) : roughness.oneMinus();
    const opacity = rangeFogFactor(uFogNear, uFogFar).oneMinus();
    return reflectionTex.rgb
      .mul(wetness)
      .mul(uReflectionStrength)
      .mul(uReflectionEnabled)
      .mul(opacity);
  })();

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
  mesh.name = "ReflectiveGround";
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  scene.add(mesh);

  function update(delta) {
    uTime.value += delta;
    uTime.needsUpdate = true;
  }

  function setRippleAmount(value) {
    uRippleAmount.value = value;
    uRippleAmount.needsUpdate = true;
  }

  function setRippleScale(value) {
    uRippleScale.value = value;
    uRippleScale.needsUpdate = true;
  }

  function setRippleSpeed(value) {
    uRippleSpeed.value = value;
    uRippleSpeed.needsUpdate = true;
  }

  let reflectionFrameCounter = 0;

  function syncReflectionSize(renderer, camera = null, resolutionScale = performanceProfile.groundResolutionScale) {
    renderer.getDrawingBufferSize(_size);
    if (camera?.viewport && renderer.xr.isPresenting) _size.set(camera.viewport.z, camera.viewport.w);
    const width = Math.max(
      1,
      Math.round(_size.width * resolutionScale),
    );
    const height = Math.max(
      1,
      Math.round(_size.height * resolutionScale),
    );
    if (renderTarget.width !== width || renderTarget.height !== height) {
      renderTarget.setSize(width, height);
    }
  }

  function setReflectionEnabled(enabled) {
    uReflectionEnabled.value = enabled ? 1 : 0;
    uReflectionEnabled.needsUpdate = true;
  }

  function updateReflection(renderer, camera, {allowXR = false, force = false, resolutionScale = performanceProfile.groundResolutionScale} = {}) {
    // A single screen-UV reflection target is not a valid per-eye XR reflection.
    if (renderer.xr?.isPresenting && !allowXR) return;
    if (uReflectionEnabled.value < 0.5) {
      return;
    }

    const frameSkip = Math.max(1, performanceProfile.groundReflectionFrameSkip);
    reflectionFrameCounter += 1;
    if (!force && reflectionFrameCounter % frameSkip !== 0) {
      return;
    }

    syncReflectionSize(renderer, camera, resolutionScale);

    // Only the plane and view are needed to construct the mirror. The render
    // below updates the rest of the scene. XR supplies absolute eye matrices.
    mesh.updateWorldMatrix(true, false, true);
    if (!renderer.xr?.isPresenting) camera.updateWorldMatrix(true, false, true);
    _reflectorWorldPos.setFromMatrixPosition(mesh.matrixWorld);
    _camWorldPos.setFromMatrixPosition(camera.matrixWorld);

    _rotationMatrix.extractRotation(mesh.matrixWorld);
    _normal.set(0, 0, 1).applyMatrix4(_rotationMatrix);

    _view.subVectors(_reflectorWorldPos, _camWorldPos);
    _view.reflect(_normal).negate().add(_reflectorWorldPos);

    _rotationMatrix.extractRotation(camera.matrixWorld);
    _lookAtPosition.set(0, 0, -1).applyMatrix4(_rotationMatrix).add(_camWorldPos);
    _target.subVectors(_reflectorWorldPos, _lookAtPosition);
    _target.reflect(_normal).negate().add(_reflectorWorldPos);

    mirrorCamera.coordinateSystem = camera.coordinateSystem;
    mirrorCamera.fov = camera.fov;
    mirrorCamera.aspect = camera.aspect;
    mirrorCamera.near = camera.near;
    mirrorCamera.far = camera.far;
    mirrorCamera.position.copy(_view);
    mirrorCamera.up.set(0, 1, 0).applyMatrix4(_rotationMatrix).reflect(_normal);
    mirrorCamera.lookAt(_target);
    mirrorCamera.updateMatrixWorld(true);
    mirrorCamera.layers.disable(RAIN_LAYER);
    mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);

    _reflectorPlane.setFromNormalAndCoplanarPoint(
      _normal,
      _reflectorWorldPos,
    );
    _reflectorPlane.applyMatrix4(mirrorCamera.matrixWorldInverse);
    _clipPlane.set(
      _reflectorPlane.normal.x,
      _reflectorPlane.normal.y,
      _reflectorPlane.normal.z,
      _reflectorPlane.constant,
    );

    const projectionMatrix = mirrorCamera.projectionMatrix;
    _q.x =
      (Math.sign(_clipPlane.x) + projectionMatrix.elements[8]) /
      projectionMatrix.elements[0];
    _q.y =
      (Math.sign(_clipPlane.y) + projectionMatrix.elements[9]) /
      projectionMatrix.elements[5];
    _q.z = -1;
    _q.w =
      (1 + projectionMatrix.elements[10]) / projectionMatrix.elements[14];
    _clipPlane.multiplyScalar(1 / _clipPlane.dot(_q));
    projectionMatrix.elements[2] = _clipPlane.x;
    projectionMatrix.elements[6] = _clipPlane.y;
    projectionMatrix.elements[10] =
      renderer.coordinateSystem === THREE.WebGPUCoordinateSystem
        ? _clipPlane.z
        : _clipPlane.z + 1;
    projectionMatrix.elements[14] = _clipPlane.w;
    uReflectionProjection.value.multiplyMatrices(projectionMatrix, mirrorCamera.matrixWorldInverse);
    uReflectionProjection.needsUpdate = true;

    const wasVisible = mesh.visible;
    mesh.visible = false;

    const prevTarget = renderer.getRenderTarget();
    const prevMRT = renderer.getMRT?.() ?? null;
    const prevAutoClear = renderer.autoClear;

    renderer.setMRT?.(null);
    renderer.setRenderTarget(renderTarget);
    renderer.autoClear = true;
    renderer.render(scene, mirrorCamera);

    renderer.setMRT?.(prevMRT);
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
    mesh.visible = wasVisible;
  }

  function dispose() {
    scene.remove(mesh);
    mesh.geometry.dispose();
    material.dispose();
    renderTarget.dispose();
    albedoMap.dispose();
    roughnessMap.dispose();
    normalMapTex.dispose();
  }

  return {
    mesh,
    material,
    renderTarget,
    uniforms: {
      uvRepeat: uUvRepeat,
      roughnessScale: uRoughnessScale,
      reflectionStrength: uReflectionStrength,
      reflectionEnabled: uReflectionEnabled,
      normalWarp: uNormalWarp,
      fogNear: uFogNear,
      fogFar: uFogFar,
      rippleAmount: uRippleAmount,
      rippleScale: uRippleScale,
      rippleSpeed: uRippleSpeed,
      rippleStrength: uRippleStrength,
      rippleNormalStrength: uRippleNormalStrength,
      reflectionProjection: uReflectionProjection,
      stereoReflection: uStereoReflection,
      roadWetness: uWetness,
    },
    update,
    setRippleAmount,
    setRippleScale,
    setRippleSpeed,
    setReflectionEnabled,
    syncReflectionSize,
    updateReflection,
    dispose,
  };
}
