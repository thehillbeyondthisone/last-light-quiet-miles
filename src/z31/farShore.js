import * as THREE from 'three/webgpu';
import {float,mix,positionLocal,sin,smoothstep,texture,uniform,vec2} from 'three/tsl';

// A strip of lights on the opposite shore. Paint once, then project from
// the driver's location onto the existing sky. A metre in the port occupies
// one texel in the desktop atlas. Mipmaps keep the windows stable in motion.
function portLights(scale){
  const canvas=document.createElement('canvas');
  canvas.width=4096*scale;canvas.height=256*scale;
  const c=canvas.getContext('2d');
  c.setTransform(scale,0,0,-scale,2048*scale,240*scale);
  let seed=3085;
  const roll=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function rect(x,y,w,h,color){
    c.fillStyle=color;c.fillRect(x,y,w,h);
  }
  function line(x,y,u,v,width,color){
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.lineWidth=width;c.strokeStyle=color;c.stroke();
  }
  function lamp(x,y,r,color){
    const gradient=c.createRadialGradient(x,y,0,x,y,r);
    gradient.addColorStop(0,color);gradient.addColorStop(.2,color+'66');gradient.addColorStop(1,color+'00');
    rect(x-r,y-r,r*2,r*2,gradient);rect(x-1.7,y-1.1,3.4,2.2,'#ffedc4');
  }
  for(let i=0;i<22;i++)lamp(roll()*4096-2048,4,97+roll()*92,i%3?'#43779a':'#a46768');
  // Two ridges of apartment blocks, with a gap for the container terminal.
  for(let layer=0;layer<2;layer++){
    for(let x=-2048;x<2048;){
      const district=Math.pow(.5+.5*Math.cos((x+198)*.009),2);
      const w=19+Math.floor(roll()*38),h=16+Math.floor(roll()*(34+district*(layer?44:121)));
      rect(x,-16,w,h+16,layer?'#142334':'#263c51');
      rect(x+w*.68,0,w*.32,h,layer?'#101c2d':'#1c3043');
      rect(x+6,h,w*.46,5,'#213042');
      const warm=roll()>.56;
      for(let y=8;y<h-3;y+=5){
        const office=roll()>.76;
        for(let i=3;i<w-3;i+=5){
          if(roll()<(office?.65:.21)){
            c.globalAlpha=.32+.68*roll();
            rect(x+i,y,office?4:2.6,2,warm?'#ffd99a':'#abecff');
          }
        }
      }
      c.globalAlpha=1;
      if(h>84){
        line(x+8,h,x+8,h+16,1.5,'#202f3d');lamp(x+8,h+16,9,'#ff4326');
        if(w>34)rect(x+w-4,h*.3,1.8,h*.68,warm?'#ff9374':'#64e6ff');
      }
      x+=w+Math.floor(roll()*8);
    }
  }
  for(const x of [-1320,-1190,-1060,52,174,296,880,984]){
    const steel='#101c29';
    for(const side of [-1,1])line(x+side*20,0,x+side*12,58,6,steel);
    rect(x-36,52,108,6,steel);rect(x-32,58,21,7,steel);
    line(x-10,58,x+2,89,4,steel);line(x+12,58,x+2,89,4,steel);
    for(const end of [-34,44,70])line(x+2,88,x+end,58,1.4,steel);
    line(x+50,56,x+50,35,1.2,steel);rect(x+46,34,8,2,steel);
    lamp(x+2,90,10,'#ff4736');lamp(x+68,57,13,'#ffc57c');lamp(x+12,53,19,'#80daf9');
  }
  for(let x=-2048;x<2048;x+=21){
    const h=3+roll()*13;
    rect(x,-16,21,h+16,'#0c1720');
    lamp(x+6,h,6+roll()*14,roll()>.25?'#feb169':'#8dffff');
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;map.name='Midnight Coast / far shore';
  return map;
}

export function bindFarShore(material,compact=false){
  const map=portLights(compact?.5:1),eye=uniform(new THREE.Vector3());
  const ray=positionLocal.normalize(),distance=float(2000).sub(eye.x).div(ray.x.max(.1));
  const point=ray.zy.mul(distance).add(eye.zy);
  const uv=point.add(vec2(2048,16)).div(vec2(4096,256));
  const coast=texture(map,uv);
  const mask=smoothstep(.2,.4,ray.x).mul(smoothstep(1780,2048,point.x.abs()).oneMinus())
    .mul(smoothstep(-16,-2,point.y)).mul(smoothstep(215,240,point.y).oneMinus());
  // A slow wave travels through the lit windows on each musical swell.
  // The unlit silhouettes stay dark, even at the peak of a vision.
  const response=uniform(0),clock=uniform(0);
  const glints=smoothstep(.052,.35,coast.g.max(coast.r));
  const wave=compact?float(.6):sin(point.x.mul(.012).add(clock)).mul(.5).add(.5);
  const lights=coast.rgb.mul(glints.mul(wave).mul(response).add(1));
  material.colorNode=mix(material.colorNode,lights,coast.a.mul(mask));
  return (state,y)=>{
    eye.value.set(state.x,y,state.z);
    const score=state.nightMix;
    if(!score)return;
    response.value=score.bay*(score.phrase*.91+score.pulse*.23)*(1+score.lsd*1.15);
    clock.value=score.clock*.96;
  };
}
