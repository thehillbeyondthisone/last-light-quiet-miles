import * as THREE from 'three/webgpu';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {getGltfLoader} from '../world/loaders/createGltfLoaders.js';
import {canvasTexture} from './visuals.js';
import {performanceProfile} from '../platform/performanceProfile.js';

const PRINT_SIZES={walletCover:[1024,640],walletCard:[1024,640],cassetteLabel:[1024,400],walletControls:[512,128],receiptFront:[768,1536],receiptBack:[768,1536],postcardFront:[1536,1024],postcardBack:[1536,1024]};
const parse=value=>typeof value==='string'?JSON.parse(value):value;
export function nightMemoryPrintSizes(profile=performanceProfile){
  const value=Number(profile.cabinMemoryPrintScale),scale=Number.isFinite(value)?Math.max(.25,Math.min(1,value)):1;
  return Object.fromEntries(Object.entries(PRINT_SIZES).map(([key,[w,h]])=>[key,[Math.round(w*scale),Math.round(h*scale)]]));
}
let standaloneLoader;
function loaderWithoutRenderer(){
  if(!standaloneLoader){const draco=new DRACOLoader();draco.setDecoderPath('/libs/draco/');standaloneLoader=new GLTFLoader().setDRACOLoader(draco);}
  return standaloneLoader;
}

// All visible surfaces come from the live Blender-authored GLB. This factory
// supplies independent item roots, live print slots and the physical lid pivot.
export async function createNightMemoryProps({renderer,profile=performanceProfile}={}){
  const {scene}=await (renderer?getGltfLoader(renderer):loaderWithoutRenderer()).loadAsync('/props/night-memory-kit.glb');
  const textures=Object.fromEntries(Object.entries(nightMemoryPrintSizes(profile)).map(([key,[w,h]])=>{
    const record=canvasTexture(w,h,(c,W,H)=>{c.fillStyle=key==='walletCover'?'#211b18':'#e8dfc8';c.fillRect(0,0,W,H);});
    record.texture.flipY=false;record.texture.anisotropy=8;return[key,record];
  }));
  const controls=textures.walletControls,c=controls.ctx,W=controls.canvas.width,H=controls.canvas.height;c.fillStyle='#222923';c.fillRect(0,0,W,H);c.fillStyle='#ddd5b9';c.textAlign='center';c.textBaseline='middle';c.font=`${H*.328}px monospace`;c.fillText('‹',W*.125,H*.5);c.fillText('›',W*.375,H*.5);c.font=`${H*.2265}px monospace`;c.fillText('LOAD',W*.75,H*.5);controls.texture.needsUpdate=true;
  const slots={},materials=new Map(),sourceMaterials=new Set();
  scene.traverse(object=>{
    object.userData.collisionHeightIgnore=true;
    if(!object.isMesh)return;
    object.castShadow=false;object.receiveShadow=true;
    const convert=source=>{
      if(materials.has(source))return materials.get(source);
      const material=new THREE.MeshStandardNodeMaterial().copy(source);materials.set(source,material);sourceMaterials.add(source);return material;
    };
    object.material=Array.isArray(object.material)?object.material.map(convert):convert(object.material);
    const key=object.userData.nightMemoryTexture;
    if(key&&textures[key]){
      slots[key]=object;
      const material=Array.isArray(object.material)?object.material[0]:object.material;
      material.map=textures[key].texture;material.emissiveMap=textures[key].texture;material.emissive.set(0xffffff);material.emissiveIntensity=.08;material.roughness=.94;material.metalness=0;material.color.set(0xffffff);material.side=THREE.FrontSide;
    }
  });
  const items={};
  for(const name of ['wallet','receipt','postcard']){
    const model=scene.getObjectByName(`NM_${name}_root`);
    if(!model)throw new Error(`Night memory kit is missing ${name}`);
    const group=new THREE.Group();group.name=`Night memory / ${name}`;group.userData.collisionHeightIgnore=true;group.add(model);
    const bounds=parse(model.userData.nightMemoryBounds);
    items[name]={group,bounds,faces:{}};
  }
  items.wallet.faces={cover:slots.walletCover,card:slots.walletCard,label:slots.cassetteLabel,controls:slots.walletControls};
  items.wallet.hinge=items.wallet.group.getObjectByName('NM_wallet_lid_hinge');
  if(!items.wallet.hinge)throw new Error('Night memory wallet is missing its lid hinge');
  items.wallet.openBounds=parse(items.wallet.group.getObjectByName('NM_wallet_root').userData.nightMemoryOpenBounds);
  items.wallet.actions=parse(items.wallet.group.getObjectByName('NM_wallet_root').userData.nightMemoryActions);
  const closed=items.wallet.hinge.quaternion.clone(),axis=new THREE.Vector3(1,0,0),turn=new THREE.Quaternion();
  items.wallet.setOpen=value=>{const t=Math.max(0,Math.min(1,value));items.wallet.hinge.quaternion.copy(closed).multiply(turn.setFromAxisAngle(axis,-Math.PI*5/6*t));};
  items.receipt.faces={front:slots.receiptFront,back:slots.receiptBack};items.postcard.faces={front:slots.postcardFront,back:slots.postcardBack};
  for(const material of sourceMaterials)material.dispose();
  function dispose(){
    const geometries=new Set();for(const item of Object.values(items)){item.group.removeFromParent();item.group.traverse(o=>{if(o.isMesh)geometries.add(o.geometry);});}
    for(const geometry of geometries)geometry.dispose();for(const material of materials.values())material.dispose();for(const record of Object.values(textures))record.texture.dispose();
  }
  return {...items,textures,dispose};
}
