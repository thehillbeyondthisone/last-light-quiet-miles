import * as THREE from 'three/webgpu';

// Original analytic botanical drawing, not a sample from the reference video.
// The three channels stay independent: tissue height, engraving, development.
export function createBotanicalAtlas({fine=true}={}){
  const size=fine?2048:1024,unit=size/2048;
  let state=0x73f2b941;
  const random=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return(state>>>0)/4294967296;};
  const between=(a,b)=>a+(b-a)*random();
  const makeCanvas=()=>{const c=document.createElement('canvas');c.width=c.height=size;return c;};
  const bodyCanvas=makeCanvas(),inkCanvas=makeCanvas(),orderCanvas=makeCanvas();
  const body=bodyCanvas.getContext('2d',{willReadFrequently:true});
  const ink=inkCanvas.getContext('2d',{willReadFrequently:true});
  const order=orderCanvas.getContext('2d',{willReadFrequently:true});
  const contexts=[body,ink,order];
  for(const ctx of contexts){ctx.lineCap='round';ctx.lineJoin='round';}
  const gray=v=>{const n=Math.round(Math.max(0,Math.min(1,v))*255);return`rgb(${n},${n},${n})`;};
  const transform=(x,y,angle,draw)=>{
    for(const ctx of contexts){ctx.save();ctx.translate(x,y);ctx.rotate(angle);}
    draw();for(const ctx of contexts)ctx.restore();
  };
  function wrap(x,y,radius,draw){
    for(const dx of [-size,0,size])for(const dy of [-size,0,size]){
      if(x+dx+radius<0||x+dx-radius>size||y+dy+radius<0||y+dy-radius>size)continue;
      for(const ctx of contexts){ctx.save();ctx.translate(dx,dy);}
      draw();for(const ctx of contexts)ctx.restore();
    }
  }
  function path(ctx,draw){ctx.beginPath();draw(ctx);}
  function stroke(draw,width,development,strength=1){
    path(ink,draw);ink.lineWidth=width;ink.strokeStyle=gray(strength);ink.stroke();
    path(order,draw);order.lineWidth=width+1.2*unit;order.strokeStyle=gray(development);order.stroke();
  }
  function leaf(x,y,angle,length,width,development,curl=0,serrated=false){
    transform(x,y,angle,()=>{
      const outline=ctx=>{
        ctx.moveTo(0,0);
        ctx.bezierCurveTo(length*.18,-width*.65,length*.65,-width,length,curl*width);
        ctx.bezierCurveTo(length*.68,width*.78+curl*width,length*.22,width*.85,0,0);
        ctx.closePath();
      };
      const tissue=body.createLinearGradient(0,-width,0,width);
      tissue.addColorStop(0,gray(.27));tissue.addColorStop(.38,gray(.65));
      tissue.addColorStop(.52,gray(.95));tissue.addColorStop(.72,gray(.56));tissue.addColorStop(1,gray(.20));
      path(body,outline);body.fillStyle=tissue;body.fill();
      const grow=order.createLinearGradient(0,0,length,0);
      grow.addColorStop(0,gray(development));grow.addColorStop(1,gray(development+.12));
      path(order,outline);order.fillStyle=grow;order.fill();
      path(ink,outline);ink.lineWidth=between(.8,1.5)*unit;ink.strokeStyle=gray(.72);ink.stroke();
      const spine=ctx=>{ctx.moveTo(0,0);ctx.quadraticCurveTo(length*.55,-width*.10,length*.96,curl*width*.94);};
      stroke(spine,1.1*unit,development+.04,.9);
      const veins=fine?7:5;
      for(let j=1;j<veins;j++){
        const t=j/veins,along=length*t;
        const span=Math.sin(Math.PI*t)**.72*width*.67;
        for(const side of [-1,1]){
          const vein=ctx=>{
            ctx.moveTo(along*.92,curl*width*t*.7);
            ctx.quadraticCurveTo(along+length*.055,side*span*.30,
              along+length*.09,side*span+curl*width*t*.7);
          };
          stroke(vein,.58*unit,development+t*.11,serrated?.65:.43);
        }
      }
      if(serrated&&fine){
        for(let j=1;j<10;j++){
          const t=j/11;
          const rib=ctx=>{ctx.moveTo(length*t,-Math.sin(t*Math.PI)*width*.65);ctx.lineTo(length*(t+.025),-Math.sin(t*Math.PI)*width*.82);};
          stroke(rib,.65*unit,development+t*.11,.55);
        }
      }
    });
  }

  function frond(x,y,angle,length,seed,small=false){
    const bend=seed.bend,phase=seed.phase;
    const position=t=>({x:t*length,y:Math.sin(t*Math.PI*1.08)*length*bend+
      Math.sin(t*Math.PI*2+phase)*length*.025*t});
    const tangent=t=>Math.atan2(Math.cos(t*Math.PI*1.08)*Math.PI*1.08*bend+
      Math.cos(t*Math.PI*2+phase)*Math.PI*2*.025*t+Math.sin(t*Math.PI*2+phase)*.025,1);
    transform(x,y,angle,()=>{
      // Progress is stamped segment by segment, so a front runs along the stem.
      let previous=position(0);
      for(let j=1;j<=28;j++){
        const t=j/28,p=position(t),old=previous;
        stroke(ctx=>{ctx.moveTo(old.x,old.y);ctx.lineTo(p.x,p.y);},
          (2.3*(1-t)+.55)*unit,seed.birth+t*.48,.8);
        previous=p;
      }
      const count=small?9:seed.pairs;
      for(let j=0;j<count;j++){
        const t=.07+(j/(count-1))*.86,p=position(t),heading=tangent(t);
        const envelope=Math.sin(Math.PI*Math.min(.99,t*.94+.025))**.55;
        const span=length*(small?.18:seed.spread)*envelope;
        const development=seed.birth+t*.48;
        for(const side of [-1,1]){
          const stagger=t+(side===1?.012:0),location=position(stagger);
          const turn=heading+side*(seed.leafAngle+t*.23)+Math.sin(j*1.9+phase)*.07;
          leaf(location.x,location.y,turn,span*(1+Math.sin(j*2.1+side+phase)*.12),
            span*(seed.fern?.14:.27),development+side*.018,
            Math.sin(j*.8+phase)*.30,seed.fern);
          // A second generation of tiny leaflets makes a frond read as fern
          // rather than a string of equally sized pointed ovals.
          if(seed.fern&&!small&&j>2&&j<count-2){
            const lx=location.x+Math.cos(turn)*span*.53;
            const ly=location.y+Math.sin(turn)*span*.53;
            for(const pinna of [-1,1])leaf(lx,ly,turn+pinna*.72,
              span*.28,span*.055,development+.1,.2,false);
          }
        }
      }
      const end=position(.94),a=tangent(.94),curlRadius=length*.055;
      stroke(ctx=>{
        ctx.moveTo(end.x,end.y);
        ctx.bezierCurveTo(length*1.04,end.y+Math.sin(a)*length*.06,
          length*1.055,end.y+curlRadius*1.8,length*.998,end.y+curlRadius*1.6);
        ctx.bezierCurveTo(length*.956,end.y+curlRadius*1.4,
          length*.973,end.y+curlRadius*.75,length*1.005,end.y+curlRadius*1.02);
      },.95*unit,seed.birth+.68,.85);
    });
  }

  const makeSeed=()=>({bend:between(-.33,.33),phase:between(0,Math.PI*2),birth:between(.015,.20),
    pairs:Math.round(between(12,19)),spread:between(.19,.26),leafAngle:between(.92,1.29),fern:random()<.63});
  // Several differently oriented branches share each root; size and density
  // vary by colony, leaving quiet intervals between dense botanical thickets.
  const colonies=Array.from({length:15},()=>({x:between(0,size),y:between(0,size),a:between(0,Math.PI*2)}));
  for(let i=0;i<45;i++){
    const colony=colonies[i%colonies.length];
    const x=colony.x+between(-90,90)*unit,y=colony.y+between(-90,90)*unit;
    const angle=colony.a+between(-1.5,1.5),length=between(175,410)*unit,seed=makeSeed();
    wrap(x,y,length*1.12,()=>frond(x,y,angle,length,seed));
  }
  for(let i=0;i<90;i++){
    const clustered=random()<.65,colony=colonies[i%colonies.length];
    const x=clustered?colony.x+between(-260,260)*unit:between(0,size);
    const y=clustered?colony.y+between(-260,260)*unit:between(0,size);
    const angle=between(0,Math.PI*2),length=between(65,175)*unit,seed=makeSeed();
    wrap(x,y,length*1.12,()=>frond(x,y,angle,length,seed,true));
  }
  for(let i=0;i<23;i++){
    const x=between(0,size),y=between(0,size),radius=between(22,62)*unit;
    const petals=Math.round(between(7,12)),rotation=between(0,Math.PI*2),birth=between(.08,.32);
    wrap(x,y,radius*1.6,()=>{
      for(let ring=0;ring<3;ring++)for(let petal=0;petal<petals;petal++){
        const a=rotation+petal/petals*Math.PI*2+ring*.21;
        const offset=radius*ring*.16;
        leaf(x+Math.cos(a)*offset,y+Math.sin(a)*offset,a,
          radius*(1-ring*.22),radius*(.22-ring*.028),birth+ring*.12,.36,false);
      }
    });
  }
  const height=body.getImageData(0,0,size,size).data;
  const engraving=ink.getImageData(0,0,size,size).data;
  const development=order.getImageData(0,0,size,size).data;
  const canvas=makeCanvas(),ctx=canvas.getContext('2d'),packed=ctx.createImageData(size,size);
  let covered=0;
  for(let i=0;i<height.length;i+=4){
    const a=Math.max(height[i+3],engraving[i+3]);
    packed.data[i]=Math.round(height[i]*height[i+3]/255);
    packed.data[i+1]=Math.round(engraving[i]*engraving[i+3]/255);
    packed.data[i+2]=development[i];packed.data[i+3]=a;
    if(a>32)covered++;
  }
  ctx.putImageData(packed,0,0);
  const texture=new THREE.CanvasTexture(canvas);
  texture.name='Botanical growth / fern, leaf and floral development atlas';
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;
  texture.generateMipmaps=true;texture.colorSpace=THREE.NoColorSpace;texture.anisotropy=4;
  texture.userData={source:'Original Canvas2D botanical drawing',size,coverage:covered/(size*size),
    channels:'R tissue height; G veins/outline; B development order; A coverage'};
  return texture;
}
