import * as THREE from 'three/webgpu';
import {uniform,texture} from 'three/tsl';
import {MILKDROP_PRESETS} from './milkdropPresets.js';
import {getListeningConsole} from './listeningConsole.js';
export {MILKDROP_PRESETS} from './milkdropPresets.js';

const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,Number.isFinite(value)?value:0));
// Free drives request the pack on first audible music. The directed side can
// warm the same instance during its startup shader pass on desktop.
// The selector uses lightweight metadata, without importing shader data at boot.
let runtimePromise;
async function loadRuntime(){
  runtimePromise??=Promise.all([
    import('butterchurn'),
    import('butterchurn-presets'),
    import('butterchurn-presets/presets/converted/Aderrasi - Kevlar Tunnel.json'),
    import('butterchurn-presets/presets/converted/Eo.S. - repeater 15 - kaleidoscope b.json'),
  ]).then(([library,pack,tunnel,kaleidoscope])=>{
    let engine=library;
    for(let i=0;i<3&&!engine.createVisualizer;i++)engine=engine.default||engine;
    let presetPack=pack;
    for(let i=0;i<3&&!presetPack.getPresets;i++)presetPack=presetPack.default||presetPack;
    const presets={...presetPack.getPresets(),
      [MILKDROP_PRESETS[1].name]:tunnel.default||tunnel,
      [MILKDROP_PRESETS[2].name]:kaleidoscope.default||kaleidoscope};
    return {createVisualizer:engine.createVisualizer,presets:MILKDROP_PRESETS.map(({name})=>{
      if(!presets[name])throw new Error(`Missing MilkDrop preset: ${name}`);
      return presets[name];
    })};
  }).catch(error=>{runtimePromise=null;throw error;});
  return runtimePromise;
}

/** Real MilkDrop presets through Butterchurn, sampled from the existing music
 * bus. One small feedback canvas feeds the cabin display and both street screens;
 * no pass is added to Three's post stack or either eye's reflection pipeline.
 */
export function createMilkdrop({road={},cockpit={},settings={values:{}},profile={},getAudioSource=()=>null,
  canvasFactory=()=>document.createElement('canvas'),runtimeLoader=loadRuntime}={}){
  const group=new THREE.Group();group.name='MilkDrop / live music displays';group.userData.collisionHeightIgnore=true;
  (cockpit.car?.parent||road.frame?.parent||cockpit.car||road.frame)?.add(group);
  const canvas=canvasFactory(),frameCanvas=canvasFactory(),outputCanvas=canvasFactory(),outputContext=outputCanvas.getContext('2d');
  // Butterchurn's WebGL backbuffer can clear before a throttled/previously
  // off-screen texture upload. Retain each completed frame synchronously.
  const textureMap=new THREE.CanvasTexture(outputContext?outputCanvas:canvas);textureMap.colorSpace=THREE.SRGBColorSpace;
  textureMap.minFilter=textureMap.magFilter=THREE.LinearFilter;textureMap.generateMipmaps=false;
  const uniforms={gate:uniform(0),gain:uniform(1)};
  // These are solid screens. Transparent sorting can draw the black bezel over
  // the feedback image when the viewing angle changes.
  const material=new THREE.MeshBasicNodeMaterial({depthWrite:true,side:THREE.DoubleSide,fog:false,toneMapped:false});
  material.name='MilkDrop / shared feedback canvas';material.colorNode=texture(textureMap).rgb.mul(uniforms.gain).mul(uniforms.gate);
  const visuals=[],geometries=[],frameTexture=new THREE.CanvasTexture(frameCanvas);
  frameTexture.colorSpace=THREE.SRGBColorSpace;frameTexture.generateMipmaps=false;
  const frameMaterial=new THREE.MeshBasicMaterial({map:frameTexture,depthWrite:true,toneMapped:false,fog:false,side:THREE.DoubleSide});
  const console=getListeningConsole(cockpit);
  const cabin=new THREE.Group();cabin.name='MilkDrop / passenger listening folio';
  cabin.userData.collisionHeightIgnore=true;
  if(console){const slot=console.layout.screen;console.hinge.add(cabin);cabin.position.set(slot.x,slot.y,.006);cabin.scale.set(slot.width/.56,slot.height/.37,.56);}
  else{group.add(cabin);cabin.position.set(.51,.975,-.53);cabin.rotation.y=-.20;}
  if(!console)cabin.scale.setScalar(.56);
  const housingGeometry=new THREE.PlaneGeometry(.56,.37);geometries.push(housingGeometry);
  const housing=new THREE.Mesh(housingGeometry,frameMaterial);housing.name='MilkDrop / labeled screen housing';cabin.add(housing);
  function display(parent,width,height,x=0,y=0,z=0){
    const geometry=new THREE.PlaneGeometry(width,height);geometries.push(geometry);
    const mesh=new THREE.Mesh(geometry,material);mesh.name='MilkDrop / live preset';mesh.position.set(x,y,z);mesh.userData.collisionHeightIgnore=true;
    mesh.visible=false;parent.add(mesh);visuals.push(mesh);return mesh;
  }
  const passenger=display(cabin,.52,.2925,0,-.008,.008);
  // Keep route screens undistorted while reusing the same feedback texture.
  if(cockpit.displays){
    passenger.material=material.clone();
    passenger.material.colorNode=texture(textureMap,cockpit.displays.screenUV).rgb.mul(uniforms.gain).mul(uniforms.gate);
  }
  const backGeometry=new THREE.BoxGeometry(.56,.37,.03);geometries.push(backGeometry);
  const backMaterial=new THREE.MeshBasicMaterial({color:0x0a1115});
  const back=new THREE.Mesh(backGeometry,backMaterial);back.position.z=-.018;cabin.add(back);
  const street=new THREE.Group();street.name='MilkDrop / route screens';group.add(street);
  // Suspended above the 2.2 m vehicle envelope, within the seated forward view.
  // These are displays, never collision surfaces. The same texture is reused.
  if(road.frame){display(street,3.2,1.8,2.4,4.15,-18);display(street,3.2,1.8,-2.4,4.15,-63);}
  const inverse=new THREE.Matrix4(),rotation=new THREE.Matrix4();
  let low=false,disposed=false,visualizer=null,source=null,runtime=null,pending=null,status='idle',error=null;
  let frames=0,renderTimer=0,presetTimer=0,presetIndex=0,lastChoice=null,previousEnabled=true,frameLabel='';

  function budget(){return low?{width:profile.milkdropLowWidth??256,height:profile.milkdropLowHeight??144,hz:profile.milkdropLowUpdateHz??12}:
    {width:profile.milkdropWidth??384,height:profile.milkdropHeight??216,hz:profile.milkdropUpdateHz??24};}
  function resize(){
    const {width,height}=budget();canvas.width=width;canvas.height=height;
    outputCanvas.width=width;outputCanvas.height=height;
    visualizer?.setRendererSize(width,height,{pixelRatio:1,textureRatio:1,meshWidth:low?20:32,meshHeight:low?12:18});
  }
  function drawFrame(){
    const message=status==='ready'?`${presetIndex+1}/${MILKDROP_PRESETS.length} · ${MILKDROP_PRESETS[presetIndex].label.toUpperCase()}`:status==='loading'?'LOADING PRESETS':status==='unavailable'?'VISUALIZER UNAVAILABLE':'PLAY MUSIC TO START';
    if(frameLabel===message)return;frameLabel=message;frameCanvas.width=768;frameCanvas.height=500;
    const context=frameCanvas.getContext('2d');if(!context)return;
    context.fillStyle='#0a1012';context.fillRect(0,0,768,500);
    context.strokeStyle='#9a8051';context.lineWidth=3;context.beginPath();context.moveTo(24,8);context.lineTo(8,8);context.lineTo(8,44);context.moveTo(744,456);context.lineTo(760,456);context.lineTo(760,492);context.lineTo(724,492);context.stroke();
    context.fillStyle='#c4c6ae';context.font='500 24px monospace';context.fillText('SIDE A / MILKDROP',24,37);
    context.fillStyle='#819b90';context.font='15px monospace';context.textAlign='right';context.fillText('VISUAL RETURN',742,34);context.textAlign='left';
    context.fillStyle='#9db7a7';context.font='20px monospace';context.fillText(status==='ready'?message:'Z31 / AFTER HOURS',24,480,720);
    if(status!=='ready'){context.font='21px monospace';context.textAlign='center';context.fillText(message,384,270);context.textAlign='left';}
    frameTexture.needsUpdate=true;
  }
  function loadPreset(index,blend=2.4){
    presetIndex=((index%MILKDROP_PRESETS.length)+MILKDROP_PRESETS.length)%MILKDROP_PRESETS.length;
    // Butterchurn normalizes preset data in place; isolate each activation.
    if(visualizer&&runtime)visualizer.loadPreset(JSON.parse(JSON.stringify(runtime.presets[presetIndex])),blend);
    presetTimer=0;drawFrame();
    return MILKDROP_PRESETS[presetIndex].name;
  }
  function stepPreset(direction){
    const selected=MILKDROP_PRESETS.findIndex(preset=>preset.key===settings.values?.milkdropPreset);
    const name=loadPreset((selected<0?presetIndex:selected)+direction);
    const choice=MILKDROP_PRESETS[presetIndex].key;lastChoice=choice;
    if(settings.set)settings.set('milkdropPreset',choice);
    else (settings.values??={}).milkdropPreset=choice;
    return name;
  }
  function disconnect(){
    if(visualizer&&source){try{visualizer.disconnectAudio(source.node);}catch{/* already disconnected */}}
    source=null;
  }
  function releaseVisualizer(){
    disconnect();
    const gl=visualizer?.renderer?.gl;
    // The private renderer owns the feedback textures and can be released as a
    // whole without touching the app renderer or disconnecting other audio taps.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();visualizer=null;
  }
  function initialize(tap){
    if(pending||visualizer||status==='unavailable'||disposed)return;
    status='loading';drawFrame();
    pending=runtimeLoader().then(loaded=>{
      if(disposed)return;
      runtime=loaded;
      visualizer=runtime.createVisualizer(tap.context,canvas,{...budget(),pixelRatio:1,textureRatio:1,meshWidth:low?20:32,meshHeight:low?12:18});
      visualizer.connectAudio(tap.node);source=tap;
      const choice=settings.values?.milkdropPreset;
      const requested=MILKDROP_PRESETS.findIndex(preset=>preset.key===choice);
      status='ready';loadPreset(requested<0?presetIndex:requested,0);lastChoice=choice||'auto';renderTimer=1;
    }).catch(cause=>{
      releaseVisualizer();status='unavailable';error=cause?.message||'MilkDrop could not initialize';drawFrame();
    }).finally(()=>{pending=null;});
  }
  async function prepare(tap){
    if(!tap||disposed||pending||visualizer)return;
    initialize(tap);await pending;
    if(disposed||!visualizer)return;
    try{
      visualizer.render({elapsedTime:1/60});
      // Complete the initial transfer while the loading screen is up. Keep
      // the display gate closed until there is real music on the head unit.
      outputContext?.drawImage(canvas,0,0);
    }catch(cause){
      releaseVisualizer();status='idle';error=cause?.message||'Visualizer warmup skipped';
    }
  }
  function update(state={},delta=0,levels={}){
    if(disposed)return;
    const dt=clamp(delta,0,.1),values=settings.values||{},enabled=values.milkdrop!==false;
    console?.update(state,dt);
    group.visible=enabled;cabin.visible=enabled;
    if(enabled&&!previousEnabled&&status==='unavailable'){status='idle';error=null;drawFrame();}
    previousEnabled=enabled;
    const gain=clamp(values.milkdropIntensity??1,0,2)*clamp(values.intensity??1.5,0,3)/1.5;
    const transport=!state.muted&&(state.volume??1)>0&&(state.source==='radio'||state.tape!==false);
    const audible=clamp(levels.energy)+clamp(levels.bass)+clamp(levels.mid)+clamp(levels.high)>.002;
    const on=enabled&&transport&&values.reactive!==false&&clamp(levels.gate)>.002&&gain>0&&audible&&!(typeof document!=='undefined'&&document.hidden);
    uniforms.gain.value=gain;
    uniforms.gate.value=on&&status==='ready'?clamp(levels.gate):0;
    visuals.forEach(mesh=>mesh.visible=uniforms.gate.value>0);
    inverse.makeTranslation(-(state.x||0),0,-(state.z||0)).premultiply(rotation.makeRotationY(-(state.heading||0)));
    inverse.decompose(street.position,street.quaternion,street.scale);
    if(!on){renderTimer=0;return;}
    const tap=getAudioSource();
    if(!tap?.context||!tap.node||tap.context.state==='suspended')return;
    if(!visualizer){initialize(tap);return;}
    if(source?.node!==tap.node){disconnect();visualizer.connectAudio(tap.node);source=tap;loadPreset(presetIndex,0);}
    const choice=values.milkdropPreset||'auto';
    if(choice!==lastChoice){lastChoice=choice;const index=MILKDROP_PRESETS.findIndex(preset=>preset.key===choice);loadPreset(index<0?presetIndex:index);}
    renderTimer+=dt;presetTimer+=dt;
    if(choice==='auto'&&presetTimer>32)loadPreset(presetIndex+1);
    const interval=1/budget().hz;
    if(renderTimer+1e-7<interval)return;
    const elapsedTime=Math.min(.15,renderTimer);renderTimer%=interval;
    try{
      visualizer.render({elapsedTime});outputContext?.drawImage(canvas,0,0);textureMap.needsUpdate=true;frames++;
    }catch(cause){
      uniforms.gate.value=0;visuals.forEach(mesh=>mesh.visible=false);releaseVisualizer();
      status='unavailable';error=cause?.message||'MilkDrop rendering stopped';drawFrame();
    }
  }
  resize();drawFrame();
  return {group,cabin,street,visuals,canvas,texture:textureMap,uniforms,update,prepare,
    get visualizer(){return visualizer;},
    setCabinMode(mode){if(console)cabin.position.x=mode==='solo'?0:console.layout.screen.x;},
    nextPreset:()=>stepPreset(1),previousPreset:()=>stepPreset(-1),
    setQuality(value){low=!!value;resize();renderTimer=0;},
    diagnostics:()=>({engine:'Butterchurn 2.6.7 / MilkDrop',status,ready:status==='ready',error,preset:MILKDROP_PRESETS[presetIndex].name,presetKey:MILKDROP_PRESETS[presetIndex].key,
      presetLabel:MILKDROP_PRESETS[presetIndex].label,presetIndex,presetCount:MILKDROP_PRESETS.length,
      active:uniforms.gate.value>0,enabled:settings.values?.milkdrop!==false,low,frames,resolution:[canvas.width,canvas.height],updateHz:budget().hz,
      screens:visuals.length,draws:visuals.length+1,extraPasses:0,extraRenderTargets:0,separateVisualizer:true,internalFeedback:true,
      audio:'existing head-unit music bus',heightExcluded:true,retainedFrames:!!outputContext,opaqueScreens:!material.transparent,
      cabinLayout:console?'passenger-listening-console':'legacy-fallback'}),
    dispose(){if(disposed)return;disposed=true;uniforms.gate.value=0;releaseVisualizer();group.removeFromParent();cabin.removeFromParent();
      if(passenger.material!==material)passenger.material.dispose();
      geometries.forEach(geometry=>geometry.dispose());material.dispose();frameMaterial.dispose();backMaterial.dispose();textureMap.dispose();frameTexture.dispose();},
  };
}
