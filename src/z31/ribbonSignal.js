const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0));

// A small circular history, shared by every ribbon. R is a triggered waveform,
// G the real logarithmic spectrum. Neutral R=128 decodes to exactly zero.
export function createRibbonSignal({width=256,rows=6}={}){
  const data=new Uint8Array(width*rows*4);
  let head=rows-1,frames=0,rms=0;
  function clear(){
    for(let i=0;i<data.length;i+=4){data[i]=128;data[i+1]=data[i+2]=0;data[i+3]=255;}
    head=rows-1;frames=0;rms=0;
  }
  function push(samples,spectrum){
    let sum=0;
    for(let i=0;i<(samples?.length??0);i++){const v=clamp(samples[i],-1,1);sum+=v*v;}
    rms=Math.sqrt(sum/Math.max(1,samples?.length??0));
    const length=samples?.length??0,window=Math.min(1024,Math.floor(length/2));
    let start=0;
    // A rising zero crossing keeps bass notes from sliding randomly between
    // uploads. Gain is bounded, so silence/noise is never normalized to full scale.
    if(rms>.0005)for(let i=1;i<Math.min(length-window,512);i++){
      if(samples[i-1]<=0&&samples[i]>0){start=i;break;}
    }
    const gain=Math.min(6,.35/Math.max(.03,rms));
    head=(head+1)%rows;frames++;
    for(let x=0;x<width;x++){
      const a=start+Math.floor(x*window/width),b=Math.min(length,start+Math.max(Math.floor((x+1)*window/width),a-start+1));
      let value=0;for(let i=a;i<b;i++)value+=clamp(samples[i],-1,1);
      value=b>a?value/(b-a):0;
      const band=x/(width-1)*Math.max(0,(spectrum?.length??0)-1),index=Math.floor(band),f=band-index;
      const low=clamp(spectrum?.[index]),high=clamp(spectrum?.[Math.min(index+1,(spectrum?.length??1)-1)]);
      const offset=(head*width+x)*4;
      data[offset]=Math.round(128+clamp(value*gain,-1,1)*127);
      data[offset+1]=Math.round((low+(high-low)*f)*255);
      data[offset+2]=Math.round(clamp(rms*4)*255);data[offset+3]=255;
    }
    return data;
  }
  clear();
  return {data,width,rows,push,clear,get head(){return head;},get frames(){return frames;},get rms(){return rms;}};
}
