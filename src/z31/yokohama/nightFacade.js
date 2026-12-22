import * as THREE from 'three/webgpu';
import {dFdx,dFdy,fract,materialColor,mix,normalLocal,normalViewGeometry,positionLocal,positionViewDirection,smoothstep,texture,vec2,vec3} from 'three/tsl';

// Each 640 × 512 elevation has one row of shops and 24 floors of offices.
// RGB stores interior light, alpha the glass coverage for the PBR finish.
// Mipmaps average the light of a whole suite before its mullions get subpixel.
const WIDTH=640,HEIGHT=512,BAY=20,LOBBY=32;
function elevation(kind){
  const glass=kind==='glass',brick=kind==='brick';
  const data=new Uint8ClampedArray(WIDTH*HEIGHT*4);
  let seed=glass?843:brick?109:417;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  // Coordinates increase from pavement to roof. Keep thin framing in the
  // texture so the mirror and both eyes see the same filtered line weights.
  function rect(x,y,w,h,rgb,gain=1,pane=255){
    const r=rgb[0]*gain,g=rgb[1]*gain,b=rgb[2]*gain;
    for(let row=y;row<y+h;row++){
      let i=4*(row*WIDTH+x);
      for(let col=0;col<w;col++){
        data[i++]=r;data[i++]=g;data[i++]=b;data[i++]=pane;
      }
    }
  }
  const frame=[5,10,15],edge=[19,32,40],unlit=[10,22,31];
  const amber=[190,132,74],pearl=[148,176,181],lagoon=[74,153,180];
  const inset=glass?1:brick?4:2;
  for(let y=0;y<HEIGHT;y+=y===0?LOBBY:BAY){
    const street=y===0,service=!street&&glass&&random()<.09;
    const bottom=y+(street?2:glass?3:5),top=y+(street?23:brick?16:18);
    const busy=random()<(glass?.18:.08);
    const litChance=street?.72:busy?.72:brick?.13:glass?.28:.23;
    rect(0,y,WIDTH,1,edge,glass?.88:.4,0);
    if(service)rect(0,y+2,WIDTH,1,lagoon,.57,0);
    for(let x=0;x<WIDTH;){
      // Neighbours share a tenant, colour temperature and blind height.
      const bays=Math.min((WIDTH-x)/BAY,1+Math.floor(random()*(street?4:glass?6:3)));
      const lit=!service&&random()<litChance;
      const warm=brick||random()<(street?.79:y<140?.51:.23);
      const tint=lit?(warm?amber:random()<.48?pearl:lagoon):unlit;
      const level=lit?.55+random()*.47:.53+random()*.55;
      const blind=street?0:Math.floor(random()**3*8);
      for(let bay=0;bay<bays;bay++){
        const left=x+bay*BAY+(street?1:inset),w=street?18:BAY-2*inset;
        const intensity=level*(.83+random()*.21),ceiling=top-blind;
        for(let row=bottom;row<top;row++){
          const t=(row-bottom)/(top-bottom);
          rect(left,row,w,1,tint,intensity*(row>=ceiling?.25:.46+t*.61));
        }
        if(lit){
          // Recessed ceiling strip, sill, desk and occasional tall partitions.
          rect(left+2,ceiling-2,w-4,1,tint,intensity*1.38);
          rect(left,bottom,w,2,tint,intensity*.28);
          rect(left+2,bottom+1,4+Math.floor(random()*6),2,tint,intensity*.20);
          if(random()<.52)rect(left+Math.floor(w*.63),bottom+2,3,street?9:4,tint,intensity*.25);
          if(street)rect(left,bottom+7,w,1,tint,intensity*.45);
        }
        if(!brick)rect(left+Math.floor(w/2),bottom,1,top-bottom,frame,1,0);
        rect(left,top,w,1,edge,.77,0);
      }
      if(street&&lit){
        const span=bays*BAY;
        // A canopy return and a backlit fascia with a contrasting end panel.
        rect(x+1,24,span-2,5,tint,level*.44,0);
        rect(x+1,24,span-2,1,tint,level*1.12,0);
        rect(x+3,25,5,4,warm?[202,71,36]:lagoon,.93,0);
        for(let i=11;i<span-4;i+=4)rect(x+i,26,2,2,tint,level*.88,0);
      }
      x+=bays*BAY;
    }
  }
  const map=new THREE.DataTexture(new Uint8Array(data.buffer),WIDTH,HEIGHT);
  map.name='Yokohama / '+kind+' night interiors';
  map.colorSpace=THREE.SRGBColorSpace;map.wrapS=THREE.RepeatWrapping;
  map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
  map.anisotropy=4;map.needsUpdate=true;
  return map;
}

export function facadeMaterial(kind){
  const glass=kind==='glass',brick=kind==='brick';
  const material=new THREE.MeshStandardNodeMaterial({name:`Yokohama / ${kind} mapped buildings`,
    color:glass?0x244352:brick?0x64382d:0x506270,metalness:glass?.33:.08});
  const atlas=elevation(kind);
  material.addEventListener('dispose',()=>atlas.dispose());
  // Local coordinates are geographic metres, also on the unwrapped city meshes.
  // Project along the face tangent, keeping the width of a bay on oblique walls.
  const p=positionLocal,n=normalLocal;
  const wall=smoothstep(.25,.55,n.y.abs()).oneMinus();
  const along=p.x.mul(n.z).sub(p.z.mul(n.x));
  const u=along.div((WIDTH/BAY)*(glass?2.75:brick?3.65:3.15));
  const above=p.y.sub(4.5),stories=above.max(0).div((glass?3.9:brick?4.2:3.45)*24);
  const lobby=above.min(0).div(4.5).add(1).mul(LOBBY/HEIGHT);
  const uv=vec2(u,lobby.add(fract(stories).mul(1-LOBBY/HEIGHT)));
  // Take derivatives before wrapping the office floors so upper towers never
  // repeat the storefront or acquire a blurry stripe at a tile boundary.
  const slope=vec2(u,lobby.add(stories.mul(1-LOBBY/HEIGHT)));
  const room=texture(atlas,uv).grad(dFdx(slope),dFdy(slope));
  const pane=room.a.mul(wall),sky=smoothstep(5,115,p.y);
  const grazing=normalViewGeometry.dot(positionViewDirection).abs().saturate().oneMinus().pow2();
  const sheen=mix(vec3(.002,.007,.011),vec3(.012,.040,.062),sky).mul(grazing.mul(.72).add(.38));
  material.colorNode=mix(materialColor.rgb,vec3(.018,.056,.079),pane);
  material.roughnessNode=mix(glass?.54:.79,.24,pane);
  material.emissiveNode=room.rgb.mul(wall).mul(brick?.73:.96).add(sheen.mul(pane));
  return material;
}
