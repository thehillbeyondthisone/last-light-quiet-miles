// Convert a pinned slice of MLIT Project PLATEAU, Yokohama FY2024, to route metres.
// Run from the repository root. No source images or external runtime services.
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises';
import {project} from './geo.mjs';
import {createYokohamaLayout} from '../../src/z31/yokohama/route.js';

const catalog='https://api.plateauview.mlit.go.jp/datacatalog/3dtiles/14100-bldg-lod2-2024/tileset.json';
const areas={
  nishi:{id:'14103',asset:'4a/84f474-71c4-4b33-a328-0c5798b79f2f',tiles:[4,5,6,7,11,35,36,39]},
  naka:{id:'14104',asset:'94/a960a4-7e19-439f-8249-b743e939102a',tiles:[279,280,281,282,369,370,371,372,373,374,376,378,380,382]},
};
const map=JSON.parse(await readFile('src/z31/yokohama/map.json','utf8'));
const layout=createYokohamaLayout(map);
const disk='.runtime/';
await mkdir(disk,{recursive:true});
await mkdir('public/yokohama/',{recursive:true});
// Load Three's bundled UMD decoder as CommonJS even inside its ESM package.
const decoderPath='node_modules/three/examples/jsm/libs/draco/';
await copyFile(decoderPath+'draco_wasm_wrapper.js',disk+'plateau-decoder.cjs');
const factory=createRequire(import.meta.url)('../../.runtime/plateau-decoder.cjs');
const D=await factory({wasmBinary:await readFile(decoderPath+'draco_decoder.wasm')});
const sha=b=>createHash('sha256').update(b).digest('hex');

function geographic(X,Y,Z){
  const radius=6378137,e2=.0066943799901413165,p=Math.hypot(X,Y);
  let lat=Math.atan2(Z,p*(1-e2)),n;
  for(let i=0;i<4;i++){
    n=radius/Math.sqrt(1-e2*Math.sin(lat)**2);
    lat=Math.atan2(Z+e2*n*Math.sin(lat),p);
  }
  const [x,z]=project({lat:lat*180/Math.PI,lon:Math.atan2(Y,X)*180/Math.PI});
  return [x,p/Math.cos(lat)-n,z];
}

function decode(b){
  const u=i=>b.readUInt32LE(i);
  if(b.toString('ascii',0,4)!=='b3dm'||u(8)!==b.length)throw Error('Expected a complete b3dm tile');
  const batch=28+u(12)+u(16),glb=batch+u(20)+u(24);
  const table=JSON.parse(b.toString('utf8',batch,batch+u(20)));
  const json=JSON.parse(b.toString('utf8',glb+20,glb+20+u(glb+12)));
  const [cx,cy,cz]=json.extensions.CESIUM_RTC.center;
  const groups=table.gml_id.map((id,i)=>({id,points:[],heights:[],height:table.attributes[i]?.['bldg:measuredHeight']}));
  for(const primitive of json.meshes[0].primitives){
    const compressed=primitive.extensions.KHR_draco_mesh_compression;
    const view=json.bufferViews[compressed.bufferView];
    const offset=glb+28+u(glb+12)+(view.byteOffset??0);
    const input=new D.DecoderBuffer(),decoder=new D.Decoder(),mesh=new D.Mesh();
    const face=new D.DracoInt32Array(),xyz=new D.DracoFloat32Array(),ids=new D.DracoFloat32Array();
    try{
      input.Init(new Int8Array(b.buffer,b.byteOffset+offset,view.byteLength),view.byteLength);
      const status=decoder.DecodeBufferToMesh(input,mesh);
      if(!status.ok())throw Error(status.error_msg());
      const attribute=key=>decoder.GetAttributeByUniqueId(mesh,compressed.attributes[key]);
      decoder.GetAttributeFloatForAllPoints(mesh,attribute('POSITION'),xyz);
      decoder.GetAttributeFloatForAllPoints(mesh,attribute('_BATCHID'),ids);
      // glTF is Y-up in a Z-up ECEF tile. Apply its basis before the RTC offset.
      const points=Array.from({length:mesh.num_points()},(_,i)=>geographic(
        cx+xyz.GetValue(i*3),cy-xyz.GetValue(i*3+2),cz+xyz.GetValue(i*3+1)));
      for(let i=0;i<mesh.num_faces();i++){
        decoder.GetFaceFromMesh(mesh,i,face);
        const group=groups[ids.GetValue(face.GetValue(0))];
        for(let j=0;j<3;j++){
          const p=points[face.GetValue(j)];
          group.points.push(p);
          group.heights.push(p[1]);
        }
      }
    }finally{for(const o of [face,xyz,ids,input,mesh,decoder])D.destroy(o);}
  }
  return groups.filter(g=>g.points.length);
}

const records=[],sources=[];
for(const [ward,{id,asset,tiles}] of Object.entries(areas)){
  const base='https://assets.cms.plateau.reearth.io/assets/'+asset+'/14100_yokohama-shi_city_2024_citygml_2_op_bldg_3dtiles_'+id+'_'+ward+'-ku_lod2/data/';
  for(const tile of tiles){
    const file='data'+tile+'.b3dm',url=base+(ward==='naka'?'0/':'')+file;
    const path=disk+ward+'-'+file;
    if(process.argv.includes('--download')){
      const response=await fetch(url);
      if(!response.ok)throw Error(url+' '+response.status);
      await writeFile(path,new Uint8Array(await response.arrayBuffer()));
    }
    const b=await readFile(path);
    const index=sources.push({url,sha256:sha(b)})-1;
    for(const group of decode(b)){
      const baseY=Math.min(...group.heights),height=Math.max(...group.heights)-baseY;
      const xs=group.points.map(p=>p[0]),zs=group.points.map(p=>p[2]);
      const x=(Math.min(...xs)+Math.max(...xs))/2,z=(Math.min(...zs)+Math.max(...zs))/2;
      if(height<4||baseY>50||baseY<26)continue;
      // Some tower solids extend down into a basement. Keep this below the flat
      // game datum rather than raising the entire building by the basement depth.
      const datum=baseY<36?39.5:baseY;
      records.push({id:group.id,index,x,z,points:group.points.map(([x,y,z])=>[x,y-datum-.06,z])});
    }
  }
}

// Half-metre scan conversion for cross-dataset overlap. This mask is only used
// offline. Neither the road topology nor its collision corridors are replaced.
const cell=(x,z)=>z*8192+x;
function rasterize(points,visit){
  const rows=points.map(p=>p[1]*2);
  for(let z=Math.ceil(Math.min(...rows));z<Math.max(...rows);z++){
    const xs=[];
    for(let j=points.length-1,i=0;i<points.length;j=i++){
      const a=points[i],b=points[j];
      if((rows[i]>z)!==(rows[j]>z))xs.push(2*(a[0]+(b[0]-a[0])*(z-rows[i])/(rows[j]-rows[i])));
    }
    xs.sort((a,b)=>a-b);
    for(let i=1;i<xs.length;i+=2)for(let x=Math.ceil(xs[i-1]);x<xs[i];x++)visit(cell(x,z));
  }
}
const protectedRoad=new Set(),covered=new Set(),geometry=[],buildings=[],skipped=[];
for(const p of layout.samples){
  for(let dz=-5;dz<=5;dz++)for(let dx=-5;dx<=5;dx++){
    if(dx*dx+dz*dz<=25)protectedRoad.add(cell(Math.round(p.x*2)+dx,Math.round(p.z*2)+dz));
  }
}
for(const {id,index,points,x,z} of records){
  const surface=new Set();
  let conflict=false,peak=points[0];
  for(let i=0;i<points.length;i+=3){
    const tri=points.slice(i,i+3);
    for(const p of tri)if(p[1]>peak[1])peak=p;
    const low=tri.some(p=>p[1]<4.5);
    rasterize(tri.map(p=>[p[0],p[2]]),key=>{
      surface.add(key);
      if(low&&protectedRoad.has(key))conflict=true;
    });
  }
  if(conflict||surface.size<20){skipped.push(id);continue;}
  for(const key of surface)covered.add(key);
  const round=x=>Math.round(x*20)/20;
  const first=geometry.length/3;
  for(const p of points)for(const v of p){
    if(!Number.isFinite(v)||Math.abs(v)>1638)throw Error('Outside tile bounds '+id);
    geometry.push(Math.round(v*20));
  }
  buildings.push({id,tile:index,x:round(x),z:round(z),peak:peak.map(round),first,count:points.length});
}
const replaced=[];
for(const b of map.buildings){
  if(b.minHeight>0||b.kind==='roof')continue;
  let area=0,overlap=0;
  rasterize(b.points,key=>{area++;if(covered.has(key))overlap++;});
  if(area&&overlap/area>.35)replaced.push(b.id);
}
const bytes=Buffer.from(Int16Array.from(geometry).buffer);
const output={attribution:'Yokohama City, MLIT Project PLATEAU FY2024, edited geometry (CC BY 4.0). Building exclusions based on © OpenStreetMap contributors (ODbL).',
  catalog,sources,scale:.05,sha256:sha(bytes),buildings,replaced};
await writeFile('public/yokohama/skyline.bin',bytes);
await writeFile('public/yokohama/skyline.json',JSON.stringify(output)+'\n');
console.log({buildings:buildings.length,omitted:skipped.length,replaced:replaced.length,triangles:geometry.length/9,bytes:bytes.length,sha256:sha(bytes)});
