import {CanvasTexture,RepeatWrapping,LinearMipmapLinearFilter,NoColorSpace} from 'three/webgpu';

const tau=Math.PI*2;
const clamp=value=>Math.max(0,Math.min(1,value));
const hash=(x,y,seed)=>{
  let h=Math.imul(x^seed,374761393)^Math.imul(y+seed,668265263);
  h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967295;
};
const smooth=value=>value*value*(3-2*value);
function periodicNoise(u,v,cells,seed){
  const x=u*cells,y=v*cells,ix=Math.floor(x),iy=Math.floor(y),fx=smooth(x-ix),fy=smooth(y-iy);
  const sample=(dx,dy)=>hash(((ix+dx)%cells+cells)%cells,((iy+dy)%cells+cells)%cells,seed);
  const a=sample(0,0)*(1-fx)+sample(1,0)*fx,b=sample(0,1)*(1-fx)+sample(1,1)*fx;
  return a*(1-fy)+b*fy;
}

// Two small, seamless authored bases. RGB stores a tangent-space micro normal;
// alpha stores thread/paint grain, reused for color, roughness and growth masks.
// Mipmaps remove the microscopic weave before it becomes subpixel shimmer.
export function createRoomSurfaceTextures({fine=true}={}){
  const size=fine?512:256;
  function packed(kind){
    const heights=new Float32Array(size*size),grains=new Float32Array(size*size);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=x/size,v=y/size,index=y*size+x;
      const fleck=hash(x,y,kind==='linen'?19:67)-.5;
      const cloud=periodicNoise(u,v,8,kind==='linen'?38:12)-.5;
      if(kind==='linen'){
        // Slightly uneven yarns and elongated slubs avoid a perfect checker
        // weave. Finer fibrils disappear naturally through the mip chain.
        const warp=u*54+Math.sin(v*tau*3)*.11+(periodicNoise(u,v*2,12,21)-.5)*.16;
        const weft=v*50+Math.sin(u*tau*2)*.10+(periodicNoise(u*2,v,14,31)-.5)*.15;
        const a=.5+.5*Math.cos(warp*tau),b=.5+.5*Math.cos(weft*tau);
        const crossing=(Math.floor(u*54)+Math.floor(v*50))%2;
        const yarn=Math.max(a*(crossing?.76:1),b*(crossing?1:.76));
        const slub=periodicNoise(u,v*4,16,74)-.5;
        const fibres=periodicNoise(u*2,v,128,96)-.5;
        const pressure=periodicNoise(u,v,4,47)-.5;
        heights[index]=.4+yarn*.145+cloud*.045+slub*.075+pressure*.045+fibres*.012+fleck*.012;
        grains[index]=clamp(.48+yarn*.16+cloud*.13+slub*.19+pressure*.12+fibres*.04+fleck*.055);
      }else{
        const grain=periodicNoise(u,v,64,89)-.5;
        const pores=periodicNoise(u,v,128,44)-.5;
        const trowel=periodicNoise(u,v,3,28)-.5;
        const paint=periodicNoise(u*2,v,16,52)-.5;
        heights[index]=.5+trowel*.025+cloud*.045+paint*.035+grain*.06+pores*.042+fleck*.010;
        grains[index]=clamp(.5+trowel*.12+cloud*.19+paint*.10+grain*.12+pores*.055+fleck*.025);
      }
    }
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
    const context=canvas.getContext('2d'),pixels=context.createImageData(size,size);
    const normalStrength=kind==='linen'?5:3.8;
    const height=(x,y)=>heights[((y+size)%size)*size+(x+size)%size];
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const i=(y*size+x)*4;
      const nx=(height(x-1,y)-height(x+1,y))*normalStrength;
      const ny=(height(x,y-1)-height(x,y+1))*normalStrength;
      const length=Math.hypot(nx,ny,1);
      pixels.data[i]=Math.round((nx/length*.5+.5)*255);
      pixels.data[i+1]=Math.round((ny/length*.5+.5)*255);
      pixels.data[i+2]=Math.round((1/length*.5+.5)*255);
      pixels.data[i+3]=Math.round(grains[y*size+x]*255);
    }
    context.putImageData(pixels,0,0);
    const texture=new CanvasTexture(canvas);texture.name=`Room / packed ${kind} grain`;
    texture.wrapS=texture.wrapT=RepeatWrapping;
    texture.colorSpace=NoColorSpace;texture.minFilter=LinearMipmapLinearFilter;
    texture.anisotropy=fine?4:2;
    // Alpha is material data, not transparency. Retain it through canvas upload.
    texture.premultiplyAlpha=false;
    return texture;
  }
  return {plaster:packed('plaster'),linen:packed('linen')};
}
