import * as THREE from 'three/webgpu';

// One print sheet, shared by every shop window, projecting sign and machine.
// The backlit artwork is original. No remote fonts, photographs or trademarks.
export const signs={
  market: ['みなとマート','MINATO MART','マート','#e6fff9','#006070','#e35d26',0],
  noodles:['麺処 海風','UMIKAZE','らーめん','#370e16','#ffd795','#dc2813',1],
  cafe:   ['珈琲と夜','NIGHT ROAST','珈琲店','#251e1b','#ffcf81','#bf6536',1],
  books:  ['海岸通書房','BOOKS','書店','#14413a','#eee2ba','#63b999',2],
  records:['横浜音盤','BAY RECORDS','レコード','#191943','#ffc5e3','#ee3579',3],
  bar:    ['波止場','WHARF NINE','バー','#131b28','#72e4fb','#e4a761',3],
  diner:  ['洋食 星の港','PORT SIDE','洋食','#7d251d','#ffdf91','#cf883f',1],
  center: ['横浜国際会議場','CONFERENCE CENTER','会議場','#122a47','#c1f6ff','#38a3d6'],
  bath:   ['みなと温泉','HARBOR SPA','温泉','#361929','#ffca83','#dc5346'],
  plaza:  ['ランドマークプラザ','LANDMARK PLAZA','プラザ','#101b2b','#ffe3a9','#ba8443'],
};

export function shopfrontAtlas(small=false){
  const scale=small?.5:1,sheet=document.createElement('canvas');
  sheet.width=2048*scale;sheet.height=1536*scale;
  const ctx=sheet.getContext('2d'),tiles={};
  ctx.scale(scale,scale);
  let seed=716;
  const random=()=>{seed=Math.imul(1664525,seed)+1013904223|0;return (seed>>>0)/4294967296;};
  const rect=(color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  function type(text,color,x,y,size,max,weight=700){
    ctx.font=weight+' '+size+'px "Yu Gothic", Meiryo, "Hiragino Sans", "Noto Sans CJK JP", sans-serif';
    ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle=color;ctx.fillText(text,x,y,max);
  }
  const dot=(color,x,y,r)=>{ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();};
  function tile(id,x,y,w,h,draw){
    ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
    draw();ctx.restore();
    tiles[id]=[(x+3)/2048,1-(y+h-3)/1536,(x+w-3)/2048,1-(y+3)/1536];
  }
  rect('#121820',0,0,2048,1536);
  Object.entries(signs).forEach(([id,[jp,en,blade,bg,ink,accent]],i)=>{
    function mark(x,y,r,base){
      dot(accent,x,y,r);dot(base,x,y,r*.79);
      if(id==='records'){
        for(let n=0;n<5;n++)dot(n%2?bg:accent,x,y,r*(.73-.13*n));
      }else if(id==='center'||id==='bar'||id==='plaza'){
        for(let j=-1;j<=1;j++)rect(ink,x+j*r*.32-r*.09,y+r*(Math.abs(j)*.4-.55),.18*r,(1-Math.abs(j)*.4)*r);
      }else type(id==='market'?'24':id==='bath'?'湯':jp[0],ink,x,y+2,r,1.3*r,900);
    }
    tile(id,(i%2)*768,Math.floor(i/2)*128,760,120,()=>{
      rect(bg,0,0,760,120);
      rect(accent,0,7,760,id==='market'?12:3);rect(id==='market'?ink:accent,0,103,760,id==='market'?14:7);
      mark(74,60,38,bg);
      type(jp,ink,295,62,58,326);
      rect(accent,490,35,2,50);type(en,ink,623,62,33,220,800);
    });
    tile(id+'Blade',i*144,648,136,300,()=>{
      rect(accent,0,0,136,300);rect(bg,7,7,122,286);
      mark(68,52,38,bg);
      [...blade].forEach((c,n)=>type(c,ink,68,94+185*(n+.5)/blade.length,Math.min(72,172/blade.length),102,900));
    });
  });
  const palette=['#a2261c','#dd9718','#ee7838','#a0be41','#285c59','#3762b5','#f0ce7f','#d1bea4'];
  for(let k=0;k<2;k++)tile('drinks'+k,1540+k*252,0,242,464,()=>{
    const trim=k?'#25568c':'#b62b25';
    rect(trim,0,0,242,464);type(k?'S O D A':'港 COFFEE','#ffefca',121,24,26,214);
    for(let row=0;row<3;row++){
      const y=44+70*row;
      rect('#e7fffe',8,y,226,52);rect('#0e2633',8,y+52,226,17);
      for(let j=0;j<10;j++){
        const x=13+22*j,h=24+Math.floor(random()*13),color=palette[Math.floor(random()*8)];
        rect(color,x,y+47-h,15,h);rect(color,x+3,y+41-h,9,6);
        rect('#f7eed9',x+1,y+21,13,8);rect('#dae7e9',x+3,y+58,10,5);
        rect(row===2?'#ff4a19':'#00cfff',x+2,y+50,11,4);
      }
    }
    rect('#eaeddf',12,264,138,97);type('冷たい',trim,80,289,25,124);
    type('¥ 120',trim,80,332,35,122);rect('#18272c',155,266,74,102);
    rect('#75e3ab',163,275,56,17);dot('#b9bfb8',195,316,14);rect('#070911',166,344,50,6);
    rect('#08131c',21,381,200,49);rect('#3c4b50',27,392,188,24);rect('#849095',29,397,184,4);
  });
  tile('guide',1446,648,164,300,()=>{
    rect('#10394c',0,0,164,300);rect('#7fdcdb',8,10,148,6);
    type('i','#f4f1d5',82,61,77,92);
    type('横浜','#e5fefa',82,120,36,141);type('YOKOHAMA','#c7f6e6',82,155,20,140);
    rect('#b1bca8',13,181,138,101);
    ctx.save();ctx.translate(75,237);ctx.rotate(-.55);
    rect('#488baa',-14,-35,59,43);rect('#313f47',-45,3,98,6);
    rect('#313f47',11,-36,5,70);dot('#f3531f',14,6,9);ctx.restore();
  });
  // Soft contact falloffs are mapped to flat patches at the surrounding paving.
  tile('falloff',1640,648,264,264,()=>{
    ctx.clearRect(0,0,264,264);
    const halo=ctx.createRadialGradient(132,132,0,132,132,127);
    halo.addColorStop(0,'#ffffff');halo.addColorStop(.4,'#ffffff7b');halo.addColorStop(1,'#ffffff00');
    rect(halo,0,0,264,264);
  });
  tile('white',1940,649,90,90,()=>rect('#fff',0,0,90,90));
  for(let k=0;k<4;k++)tile('glass'+k,(k%2)*1024,958+Math.floor(k/2)*288,1016,280,()=>{
    const interior=['#94b3ac','#b06935','#ad774a','#534971'][k];
    const lamp=['#efffdf','#ffc96b','#ffe6bd','#ffb99a'][k];
    const wall=ctx.createLinearGradient(0,0,0,280);
    wall.addColorStop(0,'#263438');wall.addColorStop(.34,interior);wall.addColorStop(.95,'#222732');
    rect(wall,0,0,1016,280);
    for(let x=20;x<1010;x+=123){
      if(k===1){rect('#453228',x+30,0,2,70);dot(lamp,x+31,69,13);rect('#27171a',x+9,51,44,17);}
      else rect(lamp,x,36,91,6);
    }
    if(k===1){
      for(let x=0;x<1010;x+=36)rect('#30141373',x,103,4,150);
      rect('#784326',0,173,1016,47);rect('#ffb05a',0,167,1016,7);
      for(let x=5;x<1000;x+=112){rect('#1d1620',x,200,71,17);rect('#261a21',x+33,212,9,48);}
    }else{
      for(let x=6;x<996;x+=203){
        if(x===412)continue;
        rect('#25313c',x,87,192,167);
        for(let y=91;y<230;y+=40){
          for(let j=x+3;j<x+170;j+=k===3?30:13){
            const h=15+Math.floor(random()*17),color=palette[Math.floor(random()*8)];
            rect(color,j,y+34-h,k===3?26:10,h);
            if(k===0)rect('#eee5ba',j,y+23,10,5);
          }
          rect(lamp,x,y+34,192,k===0?4:2);
        }
      }
    }
    rect('#1734494d',0,0,1016,280);
    for(let x=-100;x<1000;x+=215){
      ctx.save();ctx.transform(1,0,-.24,1,0,0);rect('#d7e7ff15',x,0,65,280);ctx.restore();
    }
  });
  const texture=new THREE.CanvasTexture(sheet);
  texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=small?2:4;
  texture.name='Yokohama / night shop lettering, window displays and vending artwork';
  return {texture,tiles};
}
