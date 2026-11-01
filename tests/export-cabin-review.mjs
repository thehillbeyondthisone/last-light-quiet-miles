// Capture the actual runtime cockpit for geometric inspection in live Blender.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
const folder='authoring/runtime-cabin-review';await fs.mkdir(folder,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
try{
 const page=await browser.newPage({viewport:{width:1200,height:900}});
 await page.goto('http://127.0.0.1:5196/?debug=1&scene=journey&post=0');
 await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
 const result=await page.evaluate(()=>{
  const a=window.__nightDrive,T=window.THREE,car=a.cockpit.car;car.updateMatrixWorld(true);
  const geometries={},materials={},textures={},objects=[];
  const tex=t=>{
   if(!t?.image?.toDataURL)return null;
   if(!textures[t.uuid])textures[t.uuid]=t.image.toDataURL('image/png');
   return {id:t.uuid,repeat:t.repeat.toArray(),offset:t.offset.toArray(),flipY:t.flipY};
  };
  const geom=g=>{
   if(!geometries[g.uuid]){
    const data={};for(const attr of ['position','normal','uv']){const p=g.attributes[attr];if(p)data[attr]=Array.from(p.array);}
    if(g.index)data.index=Array.from(g.index.array);geometries[g.uuid]=data;
   }
   return g.uuid;
  };
  car.traverse(o=>{
   if(!o.isMesh||o.userData.action||o.userData.wheelGrip)return;
   let visible=true;for(let p=o;p;p=p.parent)if(!p.visible)visible=false;
   const m=o.material;if(!visible||Array.isArray(m)||m.visible===false||m.colorWrite===false)return;
   if(!materials[m.uuid])materials[m.uuid]={name:m.name||m.type,color:m.color?.toArray()||[1,1,1],roughness:m.roughness??.7,metalness:m.metalness||0,emissive:m.emissive?.toArray(),emissiveIntensity:m.emissiveIntensity,opacity:m.opacity,transparent:m.transparent,doubleSide:m.side===T.DoubleSide,map:tex(m.map),basic:m.isMeshBasicMaterial};
   const path=[];for(let p=o;p&&p!==car;p=p.parent)path.unshift(p.name||p.type);
   const base={name:path.join(' / '),geometry:geom(o.geometry),material:m.uuid};
   if(o.isInstancedMesh){for(let i=0;i<o.count;i++){const matrix=new T.Matrix4();o.getMatrixAt(i,matrix);matrix.premultiply(o.matrixWorld);objects.push({...base,name:base.name+' '+i,matrix:matrix.toArray()});}}
   else objects.push({...base,matrix:o.matrixWorld.toArray()});
  });
  return {geometries,materials,textures,objects};
 });
 for(const [id,url] of Object.entries(result.textures))await fs.writeFile(`${folder}/${id}.png`,Buffer.from(url.split(',')[1],'base64'));
 delete result.textures;await fs.writeFile(`${folder}/scene.json`,JSON.stringify(result));
 console.log(JSON.stringify({objects:result.objects.length,geometries:Object.keys(result.geometries).length,materials:Object.keys(result.materials).length}));
}finally{await browser.close();}
