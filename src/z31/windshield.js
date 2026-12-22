import * as THREE from 'three/webgpu';
import {normalLocal,normalView,texture,transformNormalToView,uniform,uv,vec3} from 'three/tsl';
import {seeded} from './visuals.js';
import {createWindshieldModel,WINDSHIELD} from './windshieldModel.js';
import {createWindshieldDrops} from './windshieldDrops.js';
import {performanceProfile} from '../platform/performanceProfile.js';
import {createWindshieldTrailField} from './windshieldTrails.js';
import {createWindshieldRefractionMaterial} from '../tsl/windshieldRefraction.js';
import {createWiperWater} from './wiperWater.js';

export const WINDSHIELD_WATER_LAYER=5;

/** Swept blades share a bounded local wetness history with beads and thin film. */
export function createWindshield({glass,wipers}){
  const model=createWindshieldModel(),random=seeded(198408),dummy=new THREE.Object3D();
  const history=new THREE.DataTexture(model.pixels,model.width,model.height,THREE.RGBAFormat);
  history.name='Windshield / local swept wetness, condensation and residual film';history.colorSpace=THREE.NoColorSpace;
  history.minFilter=history.magFilter=THREE.LinearFilter;history.generateMipmaps=false;history.needsUpdate=true;
  const state=texture(history,uv());
  const filmMaterial=new THREE.MeshBasicNodeMaterial({color:0x92b8c4,transparent:true,depthWrite:false,side:THREE.DoubleSide});
  filmMaterial.opacityNode=state.r.mul(.016).add(state.b.mul(.065));
  const film=new THREE.Mesh(new THREE.PlaneGeometry(WINDSHIELD.width,WINDSHIELD.height),filmMaterial);
  film.name='Windshield / swept water film and residual trails';film.position.z=.003;film.userData.collisionHeightIgnore=true;glass.add(film);
  // Explicit channel selection matters: r185's material alphaMap conversion
  // reads red, which is water here. Condensation is packed into green.
  const fogMaterial=new THREE.MeshBasicNodeMaterial({color:0x9aa7ad,transparent:true,depthWrite:false,side:THREE.DoubleSide});
  fogMaterial.opacityNode=state.g.mul(.40);
  const condensation=new THREE.Mesh(film.geometry,fogMaterial);condensation.name='Windshield condensation';condensation.position.z=.006;condensation.userData.collisionHeightIgnore=true;glass.add(condensation);
  // Reflective fallback for scenes without post. With post, the same instanced
  // geometry samples the current background in the isolated water pass.
  const beadMaterial=new THREE.MeshPhysicalNodeMaterial({color:0xd2e0e2,roughness:.055,metalness:0,ior:1.333,clearcoat:1,clearcoatRoughness:.035,envMapIntensity:2.1,transparent:true,opacity:.38,depthWrite:false});
  const count=performanceProfile.windshieldBeadCount,beads=new THREE.InstancedMesh(new THREE.SphereGeometry(1,8,6),beadMaterial,count);
  beads.name='Windshield / airflow beads';beads.frustumCulled=false;beads.userData.collisionHeightIgnore=true;beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);glass.add(beads);
  const water=createWindshieldDrops({count,random});
  const wiperWater=createWiperWater({maxSegments:performanceProfile.wiperWaterSegments,maxBeads:performanceProfile.wiperWaterBeads});
  const beadHistory={wetnessAt:(x,y)=>model.wetnessAt(x,y),explicitWiping:true};
  const trails=createWindshieldTrailField({width:performanceProfile.windshieldTrailWidth,height:performanceProfile.windshieldTrailHeight});
  const trailTexture=new THREE.DataTexture(trails.pixels,trails.width,trails.height,THREE.RGBAFormat);
  trailTexture.name='Windshield / persistent rivulet height and gradient';trailTexture.colorSpace=THREE.NoColorSpace;
  trailTexture.minFilter=trailTexture.magFilter=THREE.LinearFilter;trailTexture.generateMipmaps=false;trailTexture.needsUpdate=true;
  const trailState=texture(trailTexture,uv());
  const trailFallback=new THREE.MeshBasicNodeMaterial({color:0xc2d7dd,transparent:true,depthWrite:false,side:THREE.DoubleSide});
  trailFallback.opacityNode=trailState.a.mul(.16);
  const trailMesh=new THREE.Mesh(film.geometry,trailFallback);
  trailMesh.name='Windshield / running water trails';trailMesh.position.z=.001;trailMesh.userData.collisionHeightIgnore=true;glass.add(trailMesh);
  const refractionStrength=uniform(performanceProfile.windshieldRefractionStrength);
  const prism=uniform(0);
  let low=false,beadClock=1,refracting=false;
  function bindScene({sceneColor,sceneDepth,rainColor,rainEnabled}){
    if(refracting)return;
    beads.material=createWindshieldRefractionMaterial({sceneColor,sceneDepth,rainColor,rainEnabled,normal:normalView,coverage:uniform(.88),strength:refractionStrength,lensShape:normalLocal,prism});
    // Height gradients are in glass-local XY, then transformed for the current
    // camera/eye. Unlike a scrolling noise mask this follows the bead's path.
    const gradient=trailState.rg.mul(255).sub(128).div(127);
    const trailNormal=transformNormalToView(vec3(gradient,1)).normalize();
    trailMesh.material=createWindshieldRefractionMaterial({sceneColor,sceneDepth,rainColor,rainEnabled,normal:trailNormal,coverage:trailState.a.mul(.74),strength:refractionStrength.mul(.55),roughness:trailState.b,prism});
    beads.layers.set(WINDSHIELD_WATER_LAYER);trailMesh.layers.set(WINDSHIELD_WATER_LAYER);
    trailMesh.renderOrder=20;beads.renderOrder=21;refracting=true;
    beadMaterial.dispose();trailFallback.dispose();
  }
  function update(s={},dt=0){
    const delta=Math.max(0,Math.min(.1,Number.isFinite(dt)?dt:0));
    prism.value=(s.nightMix?.lsd||0)*(.72+.28*(s.nightMix?.pulse||0));
    if(model.update(s,delta))history.needsUpdate=true;
    s.wiperPhase=model.phase;
    for(const arm of wipers)arm.rotation.z=model.angle;
    film.visible=beads.visible=trailMesh.visible=!low;condensation.visible=(s.fog||0)>.002;
    if(low){model.consumeWiperSweeps();return;}
    beadClock+=delta;
    if(beadClock<1/performanceProfile.windshieldBeadUpdateHz)return;
    const step=Math.min(.1,beadClock);beadClock=0;
    const sweeps=model.consumeWiperSweeps();
    for(const sweep of sweeps){
      const pickup=water.collectSweep(sweep);
      for(let i=0;i<pickup.length;i++)sweep.waterByRadius[i]+=pickup[i];
      trails.clearSweep(sweep);
    }
    water.update(s,step,beadHistory,trails.depositSegment);
    wiperWater.update(step,sweeps,{depositSegment:trails.depositSegment,depositSmear:trails.depositSmear,emitBead:water.addWaterBead});
    if(trails.update(step))trailTexture.needsUpdate=true;
    for(let i=0;i<count;i++){
      const b=water.drops[i],r=b.r*b.visible,speed=Math.hypot(b.vx,b.vy),stretch=1+Math.min(2.2,speed*28),settle=1+Math.exp(-b.age*12)*.35;
      dummy.position.set(b.x,b.y,.002);dummy.rotation.set(0,0,-Math.atan2(b.vx,b.vy||.001));dummy.scale.set(r*settle,r*stretch,r*.42/settle);dummy.updateMatrix();beads.setMatrixAt(i,dummy.matrix);
    }
    beads.instanceMatrix.needsUpdate=true;
  }
  return {update,model,history,beads,film,condensation,water,wiperWater,trails,trailTexture,trailMesh,bindScene,refractionStrength,prism,layer:WINDSHIELD_WATER_LAYER,
    setQuality(value){low=!!value;model.setQuality(low);film.visible=beads.visible=trailMesh.visible=!low;},
    diagnostics:()=>({...model.diagnostics(),beads:water.diagnostics(),wiperWater:wiperWater.diagnostics(),trails:trails.diagnostics(),beadCount:count,beadUpdateHz:performanceProfile.windshieldBeadUpdateHz,historyBytes:model.pixels.byteLength,refractionPass:refracting,refractionResolutionScale:refracting?performanceProfile.windshieldResolutionScale:0,refractionStrength:refractionStrength.value,sceneSource:refracting?'current beauty + falling rain':'reflective fallback'})};
}
