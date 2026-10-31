// Locally authored procedural PBR maps. Original code/artwork; no photo pixels.
import * as THREE from 'three/webgpu';
import {seeded} from './visuals.js';
const N=512;
function dataTexture(bytes,name,{color=false,meters=null}={}){
 const size=Math.sqrt(bytes.length/4),t=new THREE.DataTexture(bytes,size,size,THREE.RGBAFormat);t.name=name;t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.anisotropy=4;t.wrapS=t.wrapT=THREE.RepeatWrapping;if(meters)t.repeat.set(1/meters,1/meters);t.needsUpdate=true;return t;
}
function mapsFromHeight(height,name,{meters,relief,roughness=.75,colorVariation=.02,ao=null}={}){
 const size=Math.sqrt(height.length),normal=new Uint8Array(size*size*4),color=new Uint8Array(size*size*4),rough=new Uint8Array(size*size*4),occlusion=ao?new Uint8Array(size*size*4):null;
 const spacing=(meters||.28)/size;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const p=y*size+x,i=p*4,left=height[y*size+(x+size-1)%size],right=height[y*size+(x+1)%size],down=height[((y+size-1)%size)*size+x],up=height[((y+1)%size)*size+x];
  const nx=(left-right)*relief/(2*spacing),ny=(down-up)*relief/(2*spacing),length=Math.hypot(nx,ny,1);
  normal[i]=Math.round((nx/length*.5+.5)*255);normal[i+1]=Math.round((ny/length*.5+.5)*255);normal[i+2]=Math.round((1/length*.5+.5)*255);normal[i+3]=255;
  const pigment=Math.round(255*(1-colorVariation+colorVariation*height[p]));color[i]=color[i+1]=color[i+2]=pigment;color[i+3]=255;
  const r=Math.max(0,Math.min(255,Math.round(255*(roughness+(1-height[p])*.11))));rough[i]=rough[i+1]=rough[i+2]=r;rough[i+3]=255;
  if(occlusion){const a=Math.round(255*ao[p]);occlusion[i]=occlusion[i+1]=occlusion[i+2]=a;occlusion[i+3]=255;}
 }
 return{map:dataTexture(color,name+' pigment',{color:true,meters}),normalMap:dataTexture(normal,name+' normal',{meters}),roughnessMap:dataTexture(rough,name+' roughness',{meters}),...(occlusion?{aoMap:dataTexture(occlusion,name+' seam contact AO'),aoMapIntensity:.65}:{})};
}
function finishMaps(kind){
 // Small shared tiles distinguish woven fibers from fine directional metal
 // brushing, without adding geometry or a material/render-pass variant.
 const size=128,height=new Float32Array(size*size),random=seeded(kind==='metal'?519:812);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const crossed=Math.sin(x*Math.PI/4)*Math.sin(y*Math.PI/4),noise=random()-.5;
  height[y*size+x]=kind==='metal'?.50+Math.sin(y*Math.PI/2)*.08+noise*.035:.48+crossed*.17+noise*.18;
 }
 return mapsFromHeight(height,kind==='metal'?'satin trim brushing':'short woven carpet',{meters:kind==='metal'?.048:.028,relief:kind==='metal'?.000008:.00016,roughness:kind==='metal'?.23:.89,colorVariation:kind==='metal'?.008:.04});
}
function grainMaps(kind){
 const random=seeded(kind==='leather'?731:kind==='vinyl'?442:123),height=new Float32Array(N*N),cells=kind==='leather'?64:kind==='vinyl'?76:100,points=Array.from({length:cells*cells},()=>[random(),random(),random()]);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const u=x/N*cells,v=y/N*cells,cx=Math.floor(u),cy=Math.floor(v);let a=4,b=4;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const cell=points[((cy+j+cells)%cells)*cells+(cx+i+cells)%cells],d=Math.hypot(cx+i+cell[0]-u,cy+j+cell[1]-v);if(d<a){b=a;a=d;}else if(d<b)b=d;}
  const edge=Math.min(1,(b-a)*5),fine=(Math.sin(x*2.7+y*1.3)+Math.sin(x*.77-y*2.9))*.035;
  height[y*N+x]=kind==='plastic'?.48+.10*edge+fine:.22+.59*Math.sqrt(edge)+fine;
 }
 return mapsFromHeight(height,kind,{meters:kind==='leather'?.064:kind==='vinyl'?.092:.058,relief:kind==='leather'?.000065:kind==='vinyl'?.000045:.000018,roughness:kind==='leather'?.48:kind==='vinyl'?.67:.73,colorVariation:kind==='leather'?.028:.016});
}
function seatMaps(){
 const height=new Float32Array(N*N),ao=new Float32Array(N*N),random=seeded(850);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const u=x/N,v=y/N,a=(u+v)*3,b=(u-v+2)*3,edge=Math.min(Math.abs(a-Math.round(a)),Math.abs(b-Math.round(b))),seam=Math.exp(-edge*edge/ .0007);
  const fold=Math.sin(u*71+v*9)*Math.sin(v*43-u*7)*.040*Math.exp(-edge*18),stitch=seam*.08*(Math.sin((u-v)*310)>0?1:0),grain=(random()-.5)*.023;
  height[y*N+x]=.64-.37*seam+fold+stitch+grain;ao[y*N+x]=1-.21*seam;
 }
 return mapsFromHeight(height,'seat sewn diamond',{relief:.0014,roughness:.48,colorVariation:.026,ao});
}
export function applyMetricUV(geometry){
 // UV coordinates are meters on the dominant local surface plane. Texture
 // repeat is expressed in tiles/meter, avoiding giant grain on tiny controls.
 const p=geometry.attributes.position,n=geometry.attributes.normal,uv=geometry.attributes.uv;if(!p||!n||!uv)return geometry;
 for(let i=0;i<p.count;i++){const x=Math.abs(n.getX(i)),y=Math.abs(n.getY(i)),z=Math.abs(n.getZ(i));if(x>y&&x>z)uv.setXY(i,p.getZ(i),p.getY(i));else if(y>z)uv.setXY(i,p.getX(i),p.getZ(i));else uv.setXY(i,p.getX(i),p.getY(i));}return geometry;
}
export function createCockpitMaterials(){
 const vinylMaps=grainMaps('vinyl'),leatherMaps=grainMaps('leather'),plasticMaps=grainMaps('plastic'),metalMaps=finishMaps('metal'),carpetMaps=finishMaps('carpet');
 const make=(name,options,metric=true)=>{const m=new THREE.MeshStandardMaterial(options);m.name=name;m.userData.metricUV=metric;m.userData.materialGuide=true;return m;};
 const vinyl=make('Dash / molded fine-grain vinyl',{...vinylMaps,color:0x25272a,roughness:1,metalness:0,envMapIntensity:.70,normalScale:new THREE.Vector2(.85,.85)});
 const leather=make('Wheel and seat / soft leather grain',{...leatherMaps,color:0x202124,roughness:1,metalness:0,envMapIntensity:.80});
 const plastic=make('Controls / molded ABS plastic',{...plasticMaps,color:0x1e2023,roughness:1,metalness:0});
 const graphite=make('Control faces / satin black plastic',{...plasticMaps,color:0x171a1c,roughness:.86,metalness:0});
 const black=make('Recesses / dark matte plastic',{...plasticMaps,color:0x090b0d,roughness:1,metalness:0});
 const buttonCap=make('Printed pale control caps / plastic',{...plasticMaps,color:0x7d8580,roughness:.68,metalness:0});
 const silver=make('Narrow trim / satin brushed metal',{...metalMaps,color:0xbdc3c5,roughness:1,metalness:1,envMapIntensity:.90});
 const gold=make('Z badge / muted gold metal',{normalMap:metalMaps.normalMap,color:0xb2985d,roughness:.37,metalness:1,envMapIntensity:.85},false);
 const carpet=make('Footwell / short woven dark carpet',{...carpetMaps,color:0x17191b,normalScale:new THREE.Vector2(1.35,1.35),roughness:1,metalness:0,envMapIntensity:.28});
 const quiltMat=make('Seat insert / stitched leather and seam contact AO',{...seatMaps(),color:0x242528,roughness:1,metalness:0},false);
 const gaugeGlass=make('Gauge cover / lightly reflecting clear glass',{color:0x8a9997,roughness:.12,metalness:0,transparent:true,opacity:.052,depthWrite:false,envMapIntensity:.65},false);
 return{vinyl,leather,plastic,graphite,black,buttonCap,silver,gold,carpet,quiltMat,gaugeGlass};
}
