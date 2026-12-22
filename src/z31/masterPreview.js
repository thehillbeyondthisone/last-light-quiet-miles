// Garage inspection for the latest refined Blender car exported to z31-master.glb.
// It is not part of the drive: it only proves the export loads, sits at true scale and looks right in the game's renderer.
// File axes: +Y up, -Z is the car's front, origin on the ground under the front axle centre, metres.
import * as THREE from 'three/webgpu';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createCarDistanceLod} from './carDistanceLod.js';
import {shareMasterTextures,loadMasterSeatCrease,applyMasterSeatCreases} from './masterCabin.js';
import {createFrameStats} from './frameStats.js';

const status=document.querySelector('#status'),host=document.querySelector('#view');
const params=new URLSearchParams(location.search);
const VIEWS={
  outside:{eye:[4.2,1.5,-3.6],target:[0,.55,1.2]},
  rear:{eye:[-3.9,1.5,6.2],target:[0,.6,1.6]},
  driver:{eye:[-.37,1.08,1.6],target:[-.3,.86,.85],fov:70},
  cabin:{eye:[-1.2,2.3,2.6],target:[0,.5,1.35]}
};

async function main(){
  const renderer=new THREE.WebGPURenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(innerWidth,innerHeight);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
  host.append(renderer.domElement);await renderer.init();
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x15171b);
  try{const pmrem=new THREE.PMREMGenerator(renderer);scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;}catch(e){console.warn('No environment map',e);}
  scene.add(new THREE.HemisphereLight(0xffffff,0x30343c,.6));
  const sun=new THREE.DirectionalLight(0xffffff,2.2);sun.position.set(5,8,-4);scene.add(sun);
  const cabinLight=new THREE.PointLight(0xfff2e0,3,6);cabinLight.position.set(0,1.1,1.5);scene.add(cabinLight);
  const ground=new THREE.Mesh(new THREE.CircleGeometry(14,64),new THREE.MeshStandardMaterial({color:0x1b1d21,roughness:.9}));
  ground.rotation.x=-Math.PI/2;ground.position.y=-.002;scene.add(ground);
  const camera=new THREE.PerspectiveCamera(42,innerWidth/innerHeight,.02,80);
  const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;
  function setView(name){
    const v=VIEWS[name];camera.position.set(...v.eye);controls.target.set(...v.target);camera.fov=v.fov||42;camera.updateProjectionMatrix();controls.update();
    document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===name)));
  }
  document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
  setView(params.get('view') in VIEWS?params.get('view'):'outside');

  const draco=new DRACOLoader();draco.setDecoderPath('/libs/draco/');
  const loader=new GLTFLoader();loader.setDRACOLoader(draco);
  const started=performance.now(),gltf=await loader.loadAsync('/models/z31-master.glb');
  let meshes=0,triangles=0;const body=[];
  function prepareMaterials(root,collect=false){root.traverse(o=>{
    if(!o.isMesh)return;
    if(o.name==='CLUSTER_cover'||o.name==='CLUSTER_live_display_surface')o.visible=false;
    if(collect){meshes++;triangles+=(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count)/3;}
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      m.side=THREE.DoubleSide;
      // The renderer has no transmission pass here: show glass as a tinted see-through sheet instead.
      if(m.transmission>0||/roof fitted.*glass|roof fitted mirrored/i.test(m.name)||/^ROOF_.*_glass$/.test(o.name)){
        m.transmission=0;m.transparent=true;m.opacity=.13;m.depthWrite=false;m.roughness=.10;
        m.color.set(0x8fa5ac);m.metalness=0;m.emissive?.set(0x000000);
      }
    }
    if(collect&&(/^(BODY_|WHEEL_[FR][LR]_|EXT_)/.test(o.name)||(/^ROOF_/.test(o.name)&&!/^ROOF_inner_/.test(o.name))))body.push(o);
  });}
  prepareMaterials(gltf.scene,true);
  shareMasterTextures(gltf.scene);   // one upload per baked image instead of one per material slot
  const seatCreases=applyMasterSeatCreases(gltf.scene,params.get('creases')==='off'?null:await loadMasterSeatCrease());
  scene.add(gltf.scene);
  const box=new THREE.Box3().setFromObject(gltf.scene),size=box.getSize(new THREE.Vector3());
  let lodEnabled=params.get('lod')!=='off',bodyVisible=true;
  const lod=createCarDistanceLod({fullDetail:gltf.scene,load:url=>loader.loadAsync(url),prepare:root=>prepareMaterials(root)});
  lod.setForceFull(!lodEnabled);
  const toggle=document.querySelector('#toggle-body');
  toggle.addEventListener('click',()=>{bodyVisible=toggle.getAttribute('aria-pressed')!=='true';toggle.setAttribute('aria-pressed',String(bodyVisible));body.forEach(o=>o.visible=bodyVisible);lod.setForceFull(!lodEnabled||!bodyVisible);});
  const summary=`${meshes} meshes · ${Math.round(triangles).toLocaleString()} triangles · ${size.z.toFixed(3)} m long, ${size.x.toFixed(3)} m wide, ${size.y.toFixed(3)} m high · loaded in ${Math.round(performance.now()-started)} ms`;
  status.textContent=summary;
  window.__z31Master={meshes,triangles:Math.round(triangles),size:size.toArray(),min:box.min.toArray(),max:box.max.toArray(),
    features:{headlampPods:!!gltf.scene.getObjectByName('EXT_headlamp_pivot_L'),fittedRoof:!!gltf.scene.getObjectByName('ROOF_windscreen_glass'),fiveLugWheels:!!gltf.scene.getObjectByName('WHEEL_FR_nut_4')}};
  addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
  const frameStats=createFrameStats();let lastFrame=0,lastLevel=0;
  const diagnostics=()=>({...lod.diagnostics(),enabled:lodEnabled,bodyVisible,seatCreases:{materials:seatCreases.materials,meshes:seatCreases.meshes},
    backend:renderer.backend.isWebGLBackend?'WebGL2':'WebGPU',calls:renderer.info.render.drawCalls,
    renderTriangles:renderer.info.render.triangles,fps:frameStats.fps,frameMs:frameStats.summary()});
  if(params.has('debug'))window.__z31Garage={
    setCameraDistance(distance){
      if(!Number.isFinite(distance)||distance<=0)throw new Error('Camera distance must be positive');
      const direction=camera.position.clone().sub(controls.target).normalize();
      box.getCenter(controls.target);camera.position.copy(controls.target).addScaledVector(direction,distance);
      controls.update();lod.update(camera);return diagnostics();
    },
    setCamera(eye,target,fov=42){camera.position.set(...eye);controls.target.set(...target);camera.fov=fov;camera.updateProjectionMatrix();controls.update();lod.update(camera);return diagnostics();},
    setLodEnabled(value){lodEnabled=!!value;lod.setForceFull(!lodEnabled||!bodyVisible);lod.update(camera);return diagnostics();},
    resetFrameStats(){frameStats.reset();lastFrame=0;},diagnostics,
  };
  renderer.setAnimationLoop(time=>{
    controls.update();lod.update(camera);renderer.render(scene,camera);
    if(lastFrame&&!document.hidden)frameStats.add(Math.max(0,time-lastFrame));lastFrame=time;
    const detail=lod.diagnostics();window.__z31Master.lod=detail;
    if(detail.level!==lastLevel){lastLevel=detail.level;status.textContent=summary+(detail.level?` · distance detail ${detail.level} · ${Math.round(detail.activeTriangles).toLocaleString()} triangles`:'');}
  });
}
main().catch(e=>{console.error(e);status.textContent='Could not show the model: '+e.message;});
