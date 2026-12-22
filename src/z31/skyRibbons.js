import * as THREE from 'three/webgpu';
import {attribute,uniform,positionLocal,positionWorld,vec2,vec3,float,sin,cos,fract,mix,smoothstep,texture} from 'three/tsl';
import {visionPattern,visionVault} from '../tsl/visionPattern.js';
import {createDmtJourney} from './dmtJourney.js';
import {sampleVisionPassage,tempoMotionGain} from './visionPace.js';
import {sampleSkyArtwork} from './skyArtwork.js';
import {skyArtwork} from '../tsl/skyArtwork.js';

const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));
const follow=(value,target,dt,seconds)=>value+(target-value)*(1-Math.exp(-dt/seconds));

// Broad folded curtains with distinct luminous edges and dark space between them.
// Positions belong to the route frame: turning the car never drags the aurora.
export function createSkyRibbonGeometry({segments=96,count=4}={}){
  const positions=[],coords=[],indices=[];
  const paths=[[-260,160,1430,-1420,145,38],[140,510,790,-1900,190,54],
    [-430,-1050,1600,920,230,40],[1000,370,-840,-1690,160,32]];
  for(let ribbon=0;ribbon<Math.min(count,paths.length);ribbon++){
    const [x,z,dx,dz,height,width]=paths[ribbon],start=positions.length/3;
    for(let i=0;i<=segments;i++){
      const u=i/segments,phase=u*Math.PI*2;
      const cx=x+dx*u+Math.sin(phase*1.2+ribbon)*75;
      const cz=z+dz*u+Math.sin(phase*.85+ribbon*2)*95;
      const cy=height+Math.sin(phase*1.4+ribbon)*19;
      const taper=Math.sin(Math.PI*u)**.5;
      for(let j=0;j<=4;j++){
        const side=j/2-1;
        positions.push(cx+side*width*.35,cy+side*width*taper*1.3,cz+side*width*.25);
        coords.push(u,side,ribbon);
        if(i&&j){const k=start+i*5+j;indices.push(k-6,k-5,k,k-6,k,k-1);}
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('ribbonCoord',new THREE.Float32BufferAttribute(coords,3));
  geometry.setIndex(indices);geometry.computeBoundingSphere();
  // Include the largest musical displacement in CPU frustum culling.
  geometry.boundingSphere.radius+=40;return geometry;
}

/** One transparent draw, using the retained MilkDrop texture and Echo history.
 * No sky render target, feedback engine or additional post-processing pass.
 */
export function createSkyRibbons({road,settings={values:{}},echoCity=null,milkdrop=null,profile={},artworkTexture=null}){
  const root=new THREE.Group();root.name='Journey / living sky';root.userData.collisionHeightIgnore=true;
  road.frame.add(root);
  const ownVisionJourney=!echoCity?.visionJourney;
  const visionJourney=echoCity?.visionJourney??createDmtJourney({settings});
  const u={clock:uniform(0),energy:uniform(new THREE.Vector3()),gain:uniform(0),cover:uniform(1),
    milk:uniform(0),echoGain:uniform(0),echoTime:uniform(0),echoSpeed:uniform(9),
    distance:uniform(profile.skyRibbonDistance??1400),vision:visionJourney.uniforms.amount,visionClock:visionJourney.uniforms.clock,
    visionForm:visionJourney.uniforms.form,visionDetail:uniform(profile.dmtFineDetail===false?0:1),center:uniform(new THREE.Vector3()),
    passage:uniform(new THREE.Vector3(1,0,0)),spatial:uniform(0),
    artworkReady:uniform(0),artworkReveal:uniform(0),artworkClarity:uniform(0),artworkHeading:uniform(0)};
  let disposed=false,artworkStatus='disabled';
  const ownArtwork=!artworkTexture;
  let artwork=artworkTexture;
  let ready=Promise.resolve();
  if(artwork&&profile.skyArtwork!==false){u.artworkReady.value=1;artworkStatus='ready';}
  else if(profile.skyArtwork!==false&&typeof document!=='undefined'){
    artworkStatus='loading';
    ready=new Promise(resolve=>{
      artwork=new THREE.TextureLoader().load(`${import.meta.env?.BASE_URL??'/'}artwork/sky-vault-atlas.jpg`,async()=>{
        try{await artwork.image?.decode?.();}catch{/* A loaded image remains usable when decode is unsupported. */}
        if(disposed){artwork.dispose();resolve();return;}
        u.artworkReady.value=1;artworkStatus='ready';resolve();
      },undefined,()=>{if(!disposed)artworkStatus='unavailable';resolve();});
    });
    artwork.colorSpace=THREE.SRGBColorSpace;
    artwork.name='Sky / user painting arch and face atlas';
  }
  const coord=attribute('ribbonCoord','vec3'),along=coord.x,across=coord.y,id=coord.z;
  const flow=along.mul(18).add(id.mul(1.9)).sub(u.clock.mul(.17));
  const drift=vec3(sin(flow).mul(u.energy.x.mul(10).add(8)),
    sin(flow.mul(.72).add(across.mul(1.8))).mul(u.energy.y.mul(14).add(9)),cos(flow.mul(.6)).mul(6));
  const ends=smoothstep(0,.09,along).mul(float(1).sub(smoothstep(.88,1,along)));
  const edge=float(1).sub(smoothstep(.32,1,across.abs()));
  const filaments=sin(across.mul(29).add(sin(flow).mul(2.6))).mul(.5).add(.5).pow(7);
  const currents=sin(flow.mul(1.7).add(across.mul(3))).mul(.5).add(.5);
  const distanceFade=float(1).sub(smoothstep(u.distance.mul(.65),u.distance,positionWorld.xz.length()));
  // Route-space positions are available before the moving-frame transform.
  // A pure expression keeps the same graph valid for color and bloom MRT.
  const wave=echoCity?.pulse?.sample(positionLocal.add(drift),{delay:float(0)})??vec3(0);
  const palette=mix(vec3(.035,.65,.52),vec3(.48,.075,.66),sin(flow.mul(.34).add(across)).mul(.5).add(.5));
  let skyColor=palette;
  if(milkdrop?.texture){
    const sample=texture(milkdrop.texture,vec2(fract(along.mul(2.3).sub(u.clock.mul(.008)).add(id.mul(.17))),across.mul(.34).add(.5))).rgb;
    // Color is borrowed from the actual visualizer; its white peaks never turn
    // the sky into an enormous bright display.
    skyColor=mix(palette,sample.min(vec3(.65)).mul(.72).add(palette.mul(.25)),u.milk.mul(.65));
  }
  const response=u.energy.x.mul(.35).add(u.energy.y.mul(currents).mul(.7)).add(u.energy.z.mul(filaments).mul(.25));
  const light=float(.38).add(response).add(currents.mul(.17));
  const material=new THREE.MeshBasicNodeMaterial({side:THREE.DoubleSide,transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,fog:false,toneMapped:false});
  material.name='Journey / spectral silk';
  material.positionNode=positionLocal.add(drift);
  const geometryLight=visionPattern(vec2(along.mul(110),across.mul(14).add(id.mul(21))),u.visionClock,
    {amount:u.vision,detail:u.visionDetail,form:u.visionForm});
  const visionBlend=smoothstep(0,1,u.vision);
  material.colorNode=skyColor.mul(light).mul(float(1).sub(visionBlend.mul(.7)))
    .add(wave.mul(u.echoGain).mul(.9)).add(geometryLight.mul(u.vision).mul(1.1)).mul(u.gain).mul(1.5);
  material.emissiveNode=material.colorNode.mul(.2);
  material.opacityNode=edge.mul(ends).mul(distanceFade).mul(filaments.mul(.62).add(.19)).mul(u.cover)
    .mul(float(1).sub(visionBlend.mul(.78)));
  const geometry=createSkyRibbonGeometry(),mesh=new THREE.Mesh(geometry,material);
  mesh.name='Journey / Echo and MilkDrop sky ribbons';mesh.userData.collisionHeightIgnore=true;root.add(mesh);
  // A low-frequency celestial canopy fills the gaps, with sparse stars and
  // braided nebulae. Both sky draws use ordinary geometry, including in stereo.
  const direction=positionLocal.normalize();
  const skyFlow=sin(direction.x.mul(5).add(direction.z.mul(4)).add(u.clock.mul(.045)))
    .add(sin(direction.z.mul(8).sub(direction.y.mul(6)).sub(u.clock.mul(.03))).mul(.42));
  const cloud=sin(direction.y.mul(9).add(skyFlow.mul(2.5))).mul(.5).add(.5).pow(5);
  const veins=float(1).sub(smoothstep(.015,.10,sin(direction.y.mul(24).add(skyFlow.mul(6)).add(u.clock.mul(.08))).abs()));
  const starCell=direction.mul(430),cell=starCell.floor();
  const hash=fract(sin(cell.dot(vec3(127.1,311.7,74.7))).mul(43758.5453));
  const stars=smoothstep(.996,1,hash).mul(float(1).sub(smoothstep(.08,.34,fract(starCell).sub(.5).length())));
  const canopyPalette=mix(vec3(.025,.13,.19),vec3(.16,.035,.24),skyFlow.mul(.3).add(.5).clamp());
  const dream=visionVault(direction,u.visionClock,u.vision,u.visionDetail,u.visionForm,u.passage);
  const canopyWave=echoCity?.pulse?.sample(positionLocal.add(u.center),{delay:float(0)})??vec3(0);
  const canopyMaterial=new THREE.MeshBasicNodeMaterial({side:THREE.BackSide,transparent:true,depthWrite:false,
    blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
    fog:false,toneMapped:false});
  canopyMaterial.name='Journey / breathing celestial canopy';
  const skyMask=smoothstep(-.015,.18,direction.y).mul(u.cover);
  // Premultiplied color with an independent extinction alpha: at zero vision
  // this is the original additive sky. The chamber can then obscure the sky
  // behind it, retaining deep recesses instead of adding a pale luminous veil.
  let canopyColor=canopyPalette.mul(cloud.mul(.8).add(veins.mul(.15))).add(vec3(.38,.62,.75).mul(stars))
    .mul(float(1).sub(visionBlend.mul(.85))).add(dream.mul(smoothstep(.18,.95,u.vision)).mul(u.vision)
      .mul(mix(float(1.9),float(.85),u.spatial)))
    .add(canopyWave.mul(u.echoGain).mul(.13));
  let canopyAlpha=visionBlend.mul(.97);
  if(artwork&&profile.skyArtwork!==false){
    const painting=skyArtwork({atlas:artwork,direction,heading:u.artworkHeading,clock:u.visionClock,amount:u.vision,ready:u.artworkReady,
      reveal:u.artworkReveal,clarity:u.artworkClarity,flow:skyFlow});
    canopyColor=canopyColor.mul(float(1).sub(painting.a)).add(painting.rgb);
    canopyAlpha=canopyAlpha.add(painting.a.mul(float(1).sub(canopyAlpha)));
  }
  canopyMaterial.colorNode=canopyColor.mul(u.gain).mul(skyMask);
  canopyMaterial.opacityNode=skyMask.mul(canopyAlpha);
  const canopyGeometry=new THREE.SphereGeometry(profile.skyCanopyRadius??850,32,16);
  const canopy=new THREE.Mesh(canopyGeometry,canopyMaterial);canopy.name='Journey / celestial geometry';
  canopy.userData.collisionHeightIgnore=true;root.add(canopy);
  let low=false,clock=0,musicActive=false,echoActive=false,pace=1;
  const passageWeights=[1,0,0];
  const artworkPhase={};
  function update(state={},delta=0,levels={},paused=false){
    if(disposed)return;
    const dt=paused?0:clamp(delta,0,.1),values=settings.values||{},enabled=values.skyRibbons!==false;
    u.spatial.value=values.dmtSpatial!==false&&values.unfoldingCity!==false&&(values.unfoldingIntensity??.75)>0?1:0;
    const master=clamp(values.intensity??1.5,0,3)/1.5;
    root.visible=enabled&&master>0&&clamp(values.skyRibbonIntensity??.7,0,2)>0;
    const transport=(state.ignition!==false||state.parked===true)&&!state.muted&&(state.volume??1)>0&&(state.source==='radio'||state.tape!==false);
    const audible=clamp(levels.energy)+clamp(levels.bass)+clamp(levels.mid)+clamp(levels.high)>.002;
    musicActive=enabled&&values.reactive!==false&&transport&&clamp(levels.gate)>.002&&audible;
    const channels=['bass','mid','high'];
    channels.forEach((channel,i)=>{const key=['x','y','z'][i];u.energy.value[key]=follow(u.energy.value[key],musicActive?clamp(levels[channel]):0,dt,i===2?.7:1.1);});
    pace=follow(pace,tempoMotionGain(levels,musicActive),dt,2);
    clock+=dt*pace;u.clock.value=clock;
    if(ownVisionJourney)visionJourney.update(delta,paused);
    sampleSkyArtwork(u.visionClock.value,visionJourney.duration,artworkPhase);
    // Choose a place ahead of the road once per arrival. Subsequent steering
    // and head turns reveal its fixed sky position instead of dragging it along.
    if(u.artworkReveal.value<=.001&&artworkPhase.reveal>.001&&u.vision.value>.001)
      u.artworkHeading.value=Number.isFinite(state.heading)?state.heading:0;
    u.artworkReveal.value=artworkPhase.reveal;u.artworkClarity.value=artworkPhase.clarity;
    sampleVisionPassage(u.visionClock.value,visionJourney.duration,passageWeights);
    u.passage.value.fromArray(passageWeights);
    u.center.value.set(state.x??0,0,state.z??0);canopy.position.copy(u.center.value);
    u.gain.value=clamp(values.skyRibbonIntensity??.7,0,2)*master*(low?.72:1);
    u.cover.value=follow(u.cover.value,state.roadCovered?0:1,dt,.5);
    u.distance.value=low?(profile.skyRibbonLowDistance??950):(profile.skyRibbonDistance??1400);
    const timeline=echoCity?.timeline;echoActive=enabled&&!!timeline?.enabled;
    u.echoTime.value=timeline?.time??0;u.echoSpeed.value=clamp(values.echoSpeed??72,24,180);
    u.echoGain.value=echoActive?clamp(values.echoBrightness??1,0,2):0;
    u.milk.value=musicActive&&values.milkdrop!==false?clamp(milkdrop?.uniforms.gate.value??0)*clamp(values.milkdropIntensity??1,0,2):0;
    root.visible&&=u.cover.value>.002;
  }
  return {root,mesh,canopy,uniforms:u,visionJourney,ready,
    async prepareTextures(renderer){await ready;if(!disposed&&u.artworkReady.value>0)renderer.initTexture(artwork);},
    update,setQuality(value){low=!!value;canopy.visible=!low;u.visionDetail.value=!low&&profile.dmtFineDetail!==false?1:0;},
    diagnostics:()=>({enabled:settings.values.skyRibbons!==false,active:root.visible,low,musicActive,echoActive,
      milkdropActive:u.milk.value>0,energy:u.energy.value.toArray(),intensity:u.gain.value,cover:u.cover.value,
      ribbons:4,draws:low?1:2,triangles:(geometry.index.count+(low?0:canopyGeometry.index.count))/3,distance:u.distance.value,heightExcluded:true,
      dmtMode:!!settings.values.dmtMode,dmtAmount:u.vision.value,canopy:canopy.visible,pace,
      artwork:{status:artworkStatus,active:root.visible&&canopy.visible&&u.artworkReady.value>0&&u.vision.value>.001&&u.artworkReveal.value>.001,
        reveal:u.artworkReveal.value,clarity:u.artworkClarity.value,phase:artworkPhase.phase??0,heading:u.artworkHeading.value,atlasSize:[1024,512]},
      passage:['cathedral','filigree','neon chamber'][passageWeights.indexOf(Math.max(...passageWeights))],
      dmtFineDetail:u.visionDetail.value>0,dmtGeometry:'folding lattice, angular corridors and nested chambers',dmtJourney:visionJourney.diagnostics(),
      additionalRenderTargets:0,additionalPostPasses:0,sharedMilkdropTexture:!!milkdrop?.texture,routeAnchored:true}),
    dispose(){if(disposed)return;disposed=true;root.visible=false;root.removeFromParent();geometry.dispose();material.dispose();canopyGeometry.dispose();canopyMaterial.dispose();if(ownArtwork)artwork?.dispose();},
  };
}
