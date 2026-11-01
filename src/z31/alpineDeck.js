// Alpine CDA-7894 head unit with a Z31 dash kit: the alternate to the factory stereo.
// Geometry is authored in Blender (authoring/author_alpine_cda7894.py) in the center-stack
// frame. Everything printed on the nose is one canvas on front-projected UVs; the VFD is a
// second canvas. Winamp replaces this complete unit with its own face and controls.
import * as THREE from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import data from './authored/alpineGeometry.json';
import {canvasTexture} from './visuals.js';
import {reception} from './state.js';
import {drawWinampMain,WINAMP_VIEW} from './winampSkin.js';

const L=data.layout,[NW,NH]=L.noseSizeMM,[CX,CY]=L.center,MM=.001;
const ALPINE_GLOW='#58e3b9';
const toUV=(x,y)=>[(x-CX)/MM+NW/2,NH/2-(y-CY)/MM];

// ---- 14-segment VFD characters -------------------------------------------------------------
const SEG={' ':'','0':'abcdefjk','1':'bcj','2':'abGged','3':'abcdG','4':'fgGbc','5':'afgGcd','6':'afedcgG','7':'abc','8':'abcdefgG','9':'abcdfgG',
  A:'abcefgG',B:'abcdilG',C:'adef',D:'abcdil',E:'adefg',F:'aefg',G:'acdefG',H:'bcefgG',I:'adil',J:'bcde',K:'efgjm',L:'def',M:'bcefhj',N:'bcefhm',O:'abcdef',P:'abefgG',Q:'abcdefm',R:'abefgGm',S:'acdfgG',T:'ail',U:'bcdef',V:'efkj',W:'bcefkm',X:'hjkm',Y:'hjl',Z:'adjk','-':'gG','+':'gGil','/':'jk','*':'gGhijklm','_':'d','=':'dgG',"'":'i'};
function segments(w,h,t){
  const g=t*.32,Lx=t/2,R=w-t/2,T=t/2,M=h/2,B=h-t/2,C=w/2;
  const hs=(x0,x1,y)=>({poly:[[x0,y],[x0+t/2,y-t/2],[x1-t/2,y-t/2],[x1,y],[x1-t/2,y+t/2],[x0+t/2,y+t/2]]});
  const vs=(x,y0,y1)=>({poly:[[x,y0],[x+t/2,y0+t/2],[x+t/2,y1-t/2],[x,y1],[x-t/2,y1-t/2],[x-t/2,y0+t/2]]});
  const ds=(x0,y0,x1,y1)=>({line:[x0,y0,x1,y1]});
  return{a:hs(Lx+g,R-g,T),d:hs(Lx+g,R-g,B),g:hs(Lx+g,C-g,M),G:hs(C+g,R-g,M),f:vs(Lx,T+g,M-g),b:vs(R,T+g,M-g),e:vs(Lx,M+g,B-g),c:vs(R,M+g,B-g),
    i:vs(C,T+g,M-g),l:vs(C,M+g,B-g),h:ds(Lx+t*.9,T+t*.9,C-t*.55,M-t*.55),j:ds(R-t*.9,T+t*.9,C+t*.55,M-t*.55),k:ds(Lx+t*.9,B-t*.9,C-t*.55,M+t*.55),m:ds(R-t*.9,B-t*.9,C+t*.55,M+t*.55)};
}
const segCache=new Map();
// Draws `text` right-aligned into `cells` cells; '.' and ':' attach to the previous cell.
function vfdText(c,text,x,y,h,cells,lit,ghost,{pitch=h*.78,align='right',slant=.11}={}){
  const w=h*.6,t=h*.11,key=`${w}|${h}`;if(!segCache.has(key))segCache.set(key,segments(w,h,t));const S=segCache.get(key);
  const chars=[];for(const ch of String(text).toUpperCase()){if((ch==='.'||ch===':')&&chars.length){chars[chars.length-1][ch==='.'?'dp':'colon']=true;}else chars.push({ch});}
  const start=align==='right'?cells-chars.length:align==='center'?Math.floor((cells-chars.length)/2):0;
  for(let n=0;n<cells;n++){
    const item=chars[n-start],on=item?(SEG[item.ch]??''):'';
    c.save();c.translate(x+n*pitch,y);c.transform(1,0,-slant,1,slant*h,0);
    for(const [name,s] of Object.entries(S)){
      c.fillStyle=c.strokeStyle=on.includes(name)?lit:ghost;
      if(s.poly){c.beginPath();s.poly.forEach(([px,py],i)=>i?c.lineTo(px,py):c.moveTo(px,py));c.fill();}
      else{c.lineWidth=t*.78;c.lineCap='round';c.beginPath();c.moveTo(s.line[0],s.line[1]);c.lineTo(s.line[2],s.line[3]);c.stroke();}
    }
    c.fillStyle=item?.dp?lit:ghost;c.fillRect(w+t*.25,h-t,t,t);
    c.fillStyle=item?.colon?lit:ghost;c.fillRect(w+t*.25,h*.3,t,t);c.fillRect(w+t*.25,h*.64,t,t);
    c.restore();
  }
}

// ---- printed faceplate ----------------------------------------------------------------------
const MINT='#9bd9c5',RUBBER='#151619',RUBBER_MID='#4c4f55',SILVER='#80848a',INK='#dfe2e6',GOLD='#d2ab5d';
const KEY_PRINT={
  key_source:{fill:MINT,lines:[['SOURCE',-.16,2.0],['POWER',.2,1.6]]},key_band:{fill:MINT,lines:[['BAND',0,2.3]]},
  key_dn:{fill:MINT,icon:'prev',lines:[['DN',.24,1.9]]},key_up:{fill:MINT,icon:'next',lines:[['UP',.24,1.9]]},
  key_tune:{fill:RUBBER,lines:[['TUNE/A.ME',0,1.3]]},key_play:{fill:RUBBER,icon:'playpause'},key_disp:{fill:RUBBER,lines:[['DISP  B.OUT',0,1.45]]},key_mute:{fill:RUBBER,lines:[['MUTE',.12,1.45]]},
  key_f:{fill:MINT,lines:[['F',.04,2.6]]},key_angle:{fill:RUBBER_MID,lines:[['ANGLE',-.1,1.25]],icon:'updown'},key_eject:{fill:RUBBER_MID,icon:'eject'},
  key_mx:{fill:SILVER,lines:[['MX',0,2.0,'italic bold']]},key_tcorr:{fill:SILVER,lines:[['T.CORR',0,1.5]]},key_center:{fill:SILVER,lines:[['CENTER F',0,1.35]]},key_title:{fill:RUBBER,lines:[['TITLE',0,1.5]]},
};
for(let n=1;n<=6;n++)KEY_PRINT[`key_${n}`]={fill:MINT,digit:String(n)};
function roundRect(c,x0,y0,x1,y1,r){c.beginPath();c.roundRect(x0,y0,x1-x0,y1-y0,r);}
// Key face outline from the Blender export (nose mm), so slanted and stepped keys print to shape.
function keyPath(c,key){if(!key.outline){const [u0,v0,u1,v1]=key.rect;roundRect(c,u0,v0,u1,v1,1.6);return;}c.beginPath();key.outline.forEach(([u,v],i)=>i?c.lineTo(u,v):c.moveTo(u,v));c.closePath();}
// Fill plus a stroke, so the colour also covers the bevelled sides of the key.
function fillKey(c,key,color,spill){keyPath(c,key);c.fillStyle=color;c.fill();c.lineJoin='round';c.lineWidth=spill*2;c.strokeStyle=color;c.stroke();}
function font(c,size,style=''){c.font=`${style} ${size}px "Arial Narrow", Arial, Helvetica, sans-serif`;}
function label(c,text,u,v,size,color=INK,{align='center',style='',scaleX=1}={}){
  c.save();c.translate(u,v);c.scale(scaleX,1);font(c,size,style);c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';c.fillText(text,0,0);c.restore();
}
function icon(c,kind,cu,cv,s,color){
  c.fillStyle=color;const tri=(x,y,dir,size)=>{c.beginPath();c.moveTo(x+dir*size,y);c.lineTo(x-dir*size*.2,y-size*.75);c.lineTo(x-dir*size*.2,y+size*.75);c.fill();};
  if(kind==='prev'){c.fillRect(cu-s*1.25,cv-s*.75,s*.22,s*1.5);tri(cu-s*.55,cv,-1,s*.62);tri(cu+s*.25,cv,-1,s*.62);}
  if(kind==='next'){tri(cu-s*.25,cv,1,s*.62);tri(cu+s*.55,cv,1,s*.62);c.fillRect(cu+s*1.03,cv-s*.75,s*.22,s*1.5);}
  if(kind==='playpause'){tri(cu-s*.75,cv,1,s*.6);label(c,'/',cu+s*.1,cv,s*1.4,color);c.fillRect(cu+s*.55,cv-s*.6,s*.22,s*1.2);c.fillRect(cu+s*.95,cv-s*.6,s*.22,s*1.2);}
  if(kind==='eject'){c.beginPath();c.moveTo(cu,cv-s*.95);c.lineTo(cu+s*.9,cv+s*.1);c.lineTo(cu-s*.9,cv+s*.1);c.fill();c.fillRect(cu-s*.9,cv+s*.38,s*1.8,s*.3);}
  if(kind==='updown'){c.beginPath();c.moveTo(cu,cv+s*.2);c.lineTo(cu+s*.45,cv+s*.75);c.lineTo(cu-s*.45,cv+s*.75);c.fill();c.beginPath();c.moveTo(cu,cv+s*1.5);c.lineTo(cu+s*.45,cv+s*.95);c.lineTo(cu-s*.45,cv+s*.95);c.fill();}
}
function drawPrint(c,glow,keys){
  // c and glow are scaled to millimetres on the nose (u right, v down).
  c.fillStyle='#0b0c0e';c.fillRect(-2,-2,NW+4,NH+4);glow.fillStyle='#000';glow.fillRect(-2,-2,NW+4,NH+4);
  for(const key of keys){
    const p=KEY_PRINT[key.name];if(!p)continue;const [u0,v0,u1,v1]=key.rect,cu=(u0+u1)/2,cv=(v0+v1)/2,h=v1-v0,mint=p.fill===MINT;
    fillKey(c,key,p.fill,.5);
    // Translucent keys catch light at the top; the silver ones have a brushed top-to-bottom falloff.
    const shade={[MINT]:['rgba(255,255,255,.18)','rgba(40,90,80,.12)'],[SILVER]:['rgba(255,255,255,.22)','rgba(0,0,0,.18)'],[RUBBER_MID]:['rgba(255,255,255,.1)','rgba(0,0,0,.2)']}[p.fill];
    if(shade){const g=c.createLinearGradient(0,v0,0,v1);g.addColorStop(0,shade[0]);g.addColorStop(1,shade[1]);keyPath(c,key);c.fillStyle=g;c.fill();}
    if(mint)fillKey(glow,key,'#333333',.3);
    const ink=mint?'#ffffff':'#e2e4e8',glowInk=mint?'#ffffff':'#3a3a3a';
    for(const target of [[c,ink],[glow,glowInk]]){
      const [ctx,col]=target;
      for(const [text,dy,size,style] of p.lines||[])label(ctx,text,cu,cv+dy*h+(p.icon&&!['playpause','updown'].includes(p.icon)?h*.06:0),size,col,{style:style||'bold',scaleX:.92});
      if(p.icon==='prev'||p.icon==='next')icon(ctx,p.icon,cu,cv-h*.2,2.1,col);
      if(p.icon==='playpause')icon(ctx,p.icon,cu-.6,cv,1.6,col);
      if(p.icon==='eject')icon(ctx,p.icon,cu,cv,1.7,col);
      if(p.icon==='updown')icon(ctx,p.icon,cu,cv,1.2,col);
      if(p.digit)label(ctx,p.digit,u0+2.4,v1-2.0,2.5,mint?'#2f6f62':col,{style:'bold'});
    }
  }
  // Body print.
  label(c,'CAT',6.1,10.0,1.3,INK,{align:'left'});label(c,'MP3',49.3,6.4,1.35,INK,{style:'bold'});
  c.save();c.translate(60.5,5.2);c.transform(1,0,-.2,1,0,0);font(c,2.1,'bold');c.fillStyle=GOLD;c.textBaseline='middle';c.fillText('Media',0,0);let x=c.measureText('Media').width;font(c,3.0,'bold');c.fillText('X',x,0);x+=c.measureText('X').width;font(c,2.1,'bold');c.fillText('pander',x,0);c.restore();
  label(c,'MP3',71,10.8,2.0,GOLD,{style:'italic bold'});
  // MODE/Q.S. runs down the window's curved edge beside the encoder and ends in a bracket.
  const [ku,kv]=L.knobUV,R=17.8,at=a=>[ku+R*Math.cos(a),kv-R*Math.sin(a)];
  font(c,1.3,'bold');let a=34.5*Math.PI/180;
  for(const ch of 'MODE/Q.S.'){const w=c.measureText(ch).width*.92;a-=w/2/R;const [px,py]=at(a);c.save();c.translate(px,py);c.rotate(Math.PI/2-a);label(c,ch,0,0,1.3,INK,{style:'bold',scaleX:.92});c.restore();a-=(w/2+.08)/R;}
  c.strokeStyle=INK;c.lineWidth=.16;c.beginPath();c.arc(ku,kv,R-.2,-a+.05,12*Math.PI/180);c.stroke();
  const [bx,by]=at(-12*Math.PI/180);c.beginPath();c.moveTo(bx-.2*Math.cos(.21),by-.2*Math.sin(.21));c.lineTo(bx-1.1*Math.cos(.21),by-1.1*Math.sin(.21));c.stroke();
  label(c,'CD RECEIVER',123,5.6,1.75,INK,{scaleX:.95});label(c,'CDA-7894',141.5,5.6,2.05,INK,{style:'bold'});
  c.save();c.translate(150.5,5.7);c.fillStyle=INK;for(let i=0;i<5;i++){c.beginPath();const sx=i*1.05;c.moveTo(sx+.7,-1.3);c.lineTo(sx+1.15,-1.3);c.lineTo(sx+.45,1.3);c.lineTo(sx,1.3);c.fill();}c.restore();
  c.save();c.translate(156.6,5.7);c.transform(1,0,-.18,1,0,0);font(c,2.9,'900');c.fillStyle=INK;c.textBaseline='middle';c.fillText('ALPINE',0,0);c.restore();
  label(c,'((XM))',171.3,9.8,1.6,INK,{style:'bold'});label(c,'READY',171.3,11.8,.95);
  const D=6.2;roundRect(c,166.4,17.2+D,176.4,29.6+D,.6);c.strokeStyle=INK;c.lineWidth=.22;c.stroke();
  label(c,'COMPACT',171.4,19.1+D,1.0,INK,{style:'bold'});label(c,'disc',171.4,22.6+D,3.1,INK,{style:'italic 900'});label(c,'DIGITAL AUDIO',171.4,25.4+D,.78,INK,{style:'bold'});
  roundRect(c,169.4,26.6+D,173.4,28.6+D,.3);c.fillStyle=INK;c.fill();label(c,'TEXT',171.4,27.65+D,1.0,'#0b0c0e',{style:'bold'});
  label(c,'V-DRIVE 60W x 4',163.6,36.4,1.5,'#a3a7ad',{align:'right',style:'italic bold'});
  label(c,'4V',84.2,36.4,1.55,'#5bc684',{align:'left',style:'italic bold'});label(c,'PreOut',87.6,36.4,1.55,'#5bc684',{align:'left',style:'italic'});
  // Labels over the preset row (key n is centred at 88 + 12.1 (n - 1) mm).
  const LV=41.5,kc=n=>88+(n-1)*12.1;
  label(c,'SETUP',76.7,LV,1.3);label(c,'DN',85.6,LV,1.3);label(c,'FOLDER',94.05,LV,1.3);label(c,'UP',102.5,LV,1.3);
  c.fillStyle=INK;c.fillRect(87.2,LV-.09,2.6,.18);c.fillRect(98.3,LV-.09,2.6,.18);
  [['FILE SEARCH',3],['REPEAT',4],['M.I.X.',5],['SCAN',6]].forEach(([t,n])=>label(c,t,kc(n),LV,1.3));
  c.save();c.translate(156.6,40.8);c.transform(1,0,-.2,1,0,0);font(c,1.6,'italic bold');c.fillStyle=INK;c.textBaseline='middle';c.fillText('Ai',0,0);font(c,1.4,'italic');c.fillText('Changer control',2.2,0);c.restore();
  c.save();c.translate(25.5,42.6);c.transform(1,0,-.2,1,0,0);font(c,1.75,'italic bold');c.fillStyle=GOLD;c.textBaseline='middle';c.fillText('bass engine',0,0);c.restore();
  label(c,'CLK',48.8,43.0,1.2);label(c,'X-OVER',28.2,50.8,1.3);
  // Detach-release key: rubber face with an eject mark.
  const [r0,s0,r1,s1]=L.release;roundRect(c,r0-.5,s0-.5,r1+.5,s1+.5,2.6);c.fillStyle=RUBBER;c.fill();
  const rc=(r0+r1)/2,rv=(s0+s1)/2;c.fillStyle='#7a7d83';c.beginPath();c.moveTo(rc,rv-1.3);c.lineTo(rc+1.2,rv+.1);c.lineTo(rc-1.2,rv+.1);c.fill();c.fillRect(rc-1.2,rv+.5,2.4,.35);
}

export function createAlpineDeck({parent,targets,hitMaterial}){
  const group=new THREE.Group();group.name='Alpine CDA-7894 + Z31 dash kit';parent.add(group);
  const chassis=new THREE.Group();chassis.name='Alpine chassis';group.add(chassis);
  const nose=new THREE.Group();nose.name='Alpine detachable nose';group.add(nose);
  const knobPivot=new THREE.Vector3(...data.pivots.knob),knob=new THREE.Group();knob.name='Alpine rotary encoder';knob.position.copy(knobPivot);nose.add(knob);
  // Print and glow canvases in nose millimetres.
  const PW=3072,PH=Math.round(PW*NH/NW),EW=1024,EH=Math.round(EW*NH/NW);
  const print=canvasTexture(PW,PH),glow=canvasTexture(EW,EH);
  print.ctx.scale(PW/NW,PH/NH);glow.ctx.scale(EW/NW,EH/NH);print.texture.anisotropy=8;
  const flipY=t=>{t.flipY=true;return t;};flipY(print.texture);flipY(glow.texture);
  const glowColor=new THREE.Color(ALPINE_GLOW);
  const M={
    alpineBody:new THREE.MeshPhysicalMaterial({map:print.texture,roughness:.3,clearcoat:.85,clearcoatRoughness:.1}),
    alpineKey:new THREE.MeshPhysicalMaterial({map:print.texture,roughness:.38,clearcoat:.4,clearcoatRoughness:.25,emissive:glowColor.clone(),emissiveMap:glow.texture,emissiveIntensity:0}),
    alpineRubber:new THREE.MeshStandardMaterial({map:print.texture,roughness:.55,emissive:glowColor.clone(),emissiveMap:glow.texture,emissiveIntensity:0}),
    alpineChrome:new THREE.MeshStandardMaterial({color:0xdadde2,metalness:1,roughness:.15}),
    alpineKnobCap:new THREE.MeshStandardMaterial({color:0xc4c8cd,metalness:1,roughness:.3}),
    alpineRubberLight:new THREE.MeshStandardMaterial({map:print.texture,metalness:.5,roughness:.36,emissive:glowColor.clone(),emissiveMap:glow.texture,emissiveIntensity:0}),
    // Raised smoked-chrome bezel shared by the key cluster and the encoder.
    alpineBezel:new THREE.MeshPhysicalMaterial({color:0x101114,metalness:.45,roughness:.14,clearcoat:1,clearcoatRoughness:.05}),
    // Display window: the same print, glossier than the body.
    alpineLens:new THREE.MeshPhysicalMaterial({map:print.texture,roughness:.16,clearcoat:.7,clearcoatRoughness:.09}),
    alpineFrame:new THREE.MeshStandardMaterial({color:0x0f1012,roughness:.42}),
    alpineKit:new THREE.MeshStandardMaterial({color:0x151617,roughness:.82}),
    alpineKitInner:new THREE.MeshStandardMaterial({color:0x0c0c0d,roughness:.92}),
    alpineRubberMat:new THREE.MeshStandardMaterial({color:0x08080a,roughness:.96}),
    alpineGlass:new THREE.MeshPhysicalMaterial({color:0x07090c,roughness:.04,clearcoat:1,transparent:true,opacity:.32,depthWrite:false}),
    alpineLightPipe:new THREE.MeshBasicMaterial({color:0x0c1512,toneMapped:false}),
    alpineLed:new THREE.MeshBasicMaterial({color:0x2a0303,toneMapped:false}),
  };
  const DW=1024,DH=Math.round(DW*(L.display[3]-L.display[1])/(L.display[2]-L.display[0])),screen=canvasTexture(DW,DH);
  M.alpineDisplay=new THREE.MeshBasicMaterial({map:screen.texture,toneMapped:false});
  const geometryOf=(m,offset)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(m.position,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(m.normal,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(m.uv,2));g.setIndex(m.index);if(offset)g.translate(-offset.x,-offset.y,-offset.z);return g;};
  const statics=new Map(),keys=[];
  for(const [name,m] of Object.entries(data.meshes)){
    if(m.parent==='key'){
      const g=geometryOf(m);g.computeBoundingBox();const mesh=new THREE.Mesh(g,M[m.material]);mesh.name=`Alpine ${name}`;nose.add(mesh);
      const b=g.boundingBox,[u0,v1]=toUV(b.min.x,b.min.y),[u1,v0]=toUV(b.max.x,b.max.y);
      const w=Math.max(b.max.x-b.min.x,.008),h=Math.max(b.max.y-b.min.y,.008);
      const hit=new THREE.Mesh(new THREE.BoxGeometry(w,h,.006),hitMaterial);hit.position.set((b.min.x+b.max.x)/2,(b.min.y+b.max.y)/2,b.max.z);hit.userData.action=m.action;nose.add(hit);targets.push(hit);
      const key={name,mesh,hit,action:m.action,rect:[u0,v0,u1,v1],outline:m.outline,press:0};
      // Eject flips the nose down to the disc slot, then closes it again.
      hit.userData.onPress=()=>{key.press=1;if(m.action==='swapTape'&&!flipping){flipping=true;flip=0;}};keys.push(key);continue;
    }
    const holder=m.parent==='knob'?knob:m.parent==='nose'?nose:m.parent==='unit'?chassis:group,k=`${m.parent}|${m.material}`;
    if(!statics.has(k))statics.set(k,{holder,material:M[m.material],parts:[]});statics.get(k).parts.push(geometryOf(m,m.parent==='knob'?knobPivot:null));
  }
  for(const {holder,material,parts} of statics.values()){const mesh=new THREE.Mesh(mergeGeometries(parts,false),material);mesh.name=`Alpine ${material===M.alpineDisplay?'VFD':'parts'}`;holder.add(mesh);parts.forEach(g=>g.dispose());}
  // Knob: left half turns down, right half up, like the factory volume knob.
  const knobHits=[['volDown',-1],['volUp',1]].map(([action,side])=>{const hit=new THREE.Mesh(new THREE.BoxGeometry(.0125,.026,.004),hitMaterial);hit.position.set(knobPivot.x+side*.00625,knobPivot.y,knobPivot.z+.0095);hit.userData.action=action;nose.add(hit);targets.push(hit);return hit;});
  const hits=[...keys.map(k=>k.hit),...knobHits];
  drawPrint(print.ctx,glow.ctx,keys);print.texture.needsUpdate=true;glow.texture.needsUpdate=true;

  // ---- VFD ------------------------------------------------------------------------------------
  const vfd=screen.ctx,LIT='#9bdcff',HOT='#e2f6ff',GHOST='rgba(110,160,210,.085)',DIM='rgba(110,160,210,.16)';
  // A complete 275×116 Winamp main window, at its original aspect ratio. The
  // titlebar, transport, volume and balance now belong to this head unit rather
  // than being squeezed inside the Alpine's display strip.
  const winamp=new THREE.Group();winamp.name='Winamp complete head unit';group.add(winamp);
  const winampScreen=canvasTexture(WINAMP_VIEW.width,WINAMP_VIEW.height),wctx=winampScreen.ctx;
  winampScreen.texture.minFilter=winampScreen.texture.magFilter=THREE.NearestFilter;winampScreen.texture.generateMipmaps=false;
  const winampWidth=.180,winampHeight=winampWidth*WINAMP_VIEW.height/WINAMP_VIEW.width,winampZ=.041;
  const winampBody=new THREE.Mesh(new THREE.BoxGeometry(winampWidth+.004,winampHeight+.004,.016),new THREE.MeshStandardMaterial({color:0x080a0d,roughness:.46}));winampBody.position.set(CX,CY,winampZ-.009);winamp.add(winampBody);
  const winampMaterial=new THREE.MeshBasicMaterial({map:winampScreen.texture,toneMapped:false});
  const winampFace=new THREE.Mesh(new THREE.PlaneGeometry(winampWidth,winampHeight),winampMaterial);winampFace.name='Winamp full faceplate';winampFace.position.set(CX,CY,winampZ);winamp.add(winampFace);
  const winampHits=[];
  function skinControl(action,x,y,w,h){
    const hit=new THREE.Mesh(new THREE.BoxGeometry(w/WINAMP_VIEW.width*winampWidth,h/WINAMP_VIEW.height*winampHeight,.003),hitMaterial);
    hit.position.set(CX+((x+w/2)/WINAMP_VIEW.width-.5)*winampWidth,CY+(.5-(y+h/2)/WINAMP_VIEW.height)*winampHeight,winampZ+.002);
    hit.userData.action=action;hit.userData.headUnit='winamp';winamp.add(hit);targets.push(hit);winampHits.push(hit);
  }
  [['trackDown',16,88,23,18],['tape',39,88,23,18],['tape',62,88,23,18],['tapeStop',85,88,23,18],['trackUp',108,88,22,18],['swapTape',136,89,22,16],
    ['volDown',107,57,34,13],['volUp',141,57,34,13],['balL',177,57,19,13],['balR',196,57,19,13],
    ['deckSource',6,2,30,12],['deckView',244,2,25,12],['defeat',219,58,23,12],['repeat',242,58,23,12],['tapeRew',16,72,124,10],['tapeFF',140,72,124,10]].forEach(args=>skinControl(...args));
  const raw=new Float32Array(19),bars=new Float32Array(19),peaks=new Float32Array(19);
  let skin=null,spectrumSource=null,welcome=0,lastIgnition=false,lastVolume=null,volumeShown=0,scroll=0,radioSince=0,lastSource='',flip=0,flipping=false,angle=0,drawTimer=1,ledTime=0,visible=false,skinMode=false;
  const two=n=>String(n).padStart(2,'0'),mmss=t=>`${Math.floor(t/60)}:${two(Math.floor(t%60))}`;
  function indicator(text,x,y,on,size=15){vfd.font=`bold ${size}px "Arial Narrow", Arial, sans-serif`;vfd.fillStyle=on?LIT:GHOST;vfd.fillText(text,x,y);}
  function drawAlpine(s,time){
    vfd.textBaseline='middle';vfd.textAlign='left';
    const radio=s.source==='radio',rx=radio?reception(s):null,on=s.ignition;
    // Left: Front/Center analyzer matrix over the Sub.W level ring.
    indicator('Front/Center',20,14,on,13);
    for(let col=0;col<10;col++){const v=(bars[col*2]+bars[Math.min(18,col*2+1)])/2,lit=on?Math.round(v*7):0;for(let row=0;row<7;row++){vfd.fillStyle=6-row<lit?LIT:GHOST;vfd.fillRect(26+col*19,30+row*12,14,8);}}
    const sub=on?Math.round(Math.min(1,(bars[0]+bars[1]+bars[2])/2.4)*14):0;
    for(let i=0;i<14;i++){const a0=Math.PI*(.75+i*1.5/14),a1=a0+Math.PI*1.5/14*.72;vfd.beginPath();vfd.arc(122,196,64,a0,a1);vfd.arc(122,196,50,a1,a0,true);vfd.closePath();vfd.fillStyle=i<sub?LIT:GHOST;vfd.fill();}
    vfd.strokeStyle=on?DIM:GHOST;vfd.lineWidth=3;vfd.beginPath();vfd.arc(122,196,30,0,Math.PI*2);vfd.stroke();vfd.beginPath();vfd.arc(122,196,12,0,Math.PI*2);vfd.stroke();
    indicator('Sub.W',96,256,on&&s.bass>0,15);indicator('Level',6,262,on,14);
    // Upper line: source, preset and status flags.
    const head=radio?`${s.band}1`:'DISC',pre=radio&&s.preset?String(s.preset):'';
    vfdText(vfd,head,282,10,40,4,on?LIT:GHOST,GHOST,{align:'left'});vfdText(vfd,pre,416,10,40,1,on?LIT:GHOST,GHOST);
    const stereo=radio&&s.band==='FM'&&rx.strength>.45;
    indicator('(XM)',500,28,false);indicator('(ST)',566,28,on&&stereo);indicator('DX SEEK',632,28,on&&s.dx);indicator('IN',740,28,false);indicator('M.I.X',790,28,false);indicator('ST.M',866,28,false);
    indicator('TAG',500,62,on&&!radio,13);indicator('FRAME',546,62,false,13);indicator('DISC',606,62,on&&!radio,13);indicator('TRACK',656,62,on&&!radio,13);indicator('FOLDER',720,62,false,13);
    indicator(radio?(rx.station&&rx.strength>.3?rx.station.name:'NO SIGNAL'):(s.tapeName||'').toUpperCase().slice(0,18),790,62,on,13);
    // Main line.
    let main='';
    if(on&&welcome>0)main='ALPINE';
    else if(on&&s.muted)main=Math.floor(time*2)%2?'MUTE':'';
    else if(on&&volumeShown>0)main=`VOL ${two(Math.round(s.volume*35))}`;
    else if(on&&s.deckClock){const now=new Date();main=`${s.clock24?two(now.getHours()):now.getHours()%12||12}:${two(now.getMinutes())}`;}
    else if(on&&radio)main=s.band==='FM'?s.FM.toFixed(1):String(s.AM);
    else if(on)main=`T${two(s.tapeIndex+1)} ${s.tape?'':'II '}${mmss(s.tapeTime||0)}`;
    vfdText(vfd,main,300,92,92,10,on?HOT:GHOST,GHOST,{pitch:70,align:welcome>0?'center':'right'});
    // Bottom flags.
    [['MX',s.metal],['B.ENG',s.bass!==0],['B.Wide',false],['SUB.W',s.bass>0],['RPT',!radio&&s.repeat],['ALL',false],['SCN',false],['Frequency',radio]].forEach(([t,v],i)=>indicator(t,300+i*86,252,on&&v,14));
  }
  function drawWinamp(s){
    const radio=s.source==='radio',rx=radio?reception(s):null;
    const title=radio?`${s.band==='FM'?s.FM.toFixed(1):s.AM} ${s.band} - ${rx.station&&rx.strength>.3?rx.station.name:'no signal'}`:`${s.tapeIndex+1}. ${s.tapeName||'Tape'}${s.tapeDuration?` (${mmss(s.tapeDuration)})`:''}`;
    drawWinampMain(wctx,skin,{seconds:radio?performance.now()/1000-radioSince:s.tapeTime||0,play:!s.ignition?'stop':radio||s.tape?'play':'pause',title:`${title}  ***  `,scroll,
      kbps:radio?(s.band==='FM'?128:32):192,khz:radio?(s.band==='FM'?44:22):44,stereo:!radio||(s.band==='FM'&&rx.strength>.45),mono:radio&&(s.band==='AM'||rx.strength<=.45),
      volume:s.volume,balance:s.balance/5,position:!radio&&s.tapeDuration?Math.min(1,(s.tapeTime||0)/s.tapeDuration):null,spectrum:s.ignition?bars:raw.fill(0),peaks:s.ignition?peaks:raw,eq:s.bass!==0||s.treble!==0||s.metal,pl:s.repeat});
    winampScreen.texture.needsUpdate=true;
  }
  function draw(s,time){
    vfd.fillStyle='#020509';vfd.fillRect(0,0,DW,DH);
    if(skinMode)drawWinamp(s);else drawAlpine(s,time);
    if(s.ignition&&s.deckView===1&&!skin&&welcome<=0){vfd.fillStyle='rgba(2,5,9,.85)';vfd.fillRect(296,88,720,104);vfdText(vfd,'NO SKIN',300,92,92,10,HOT,GHOST,{pitch:70});}
    screen.texture.needsUpdate=true;
  }

  // ---- motion ----------------------------------------------------------------------------------
  const top=new THREE.Vector3(...data.pivots.noseTop),bottom=new THREE.Vector3(...data.pivots.noseBottom),q=new THREE.Quaternion(),xAxis=new THREE.Vector3(1,0,0),tmp=new THREE.Vector3();
  function placeNose(pivot,rotation,slide){q.setFromAxisAngle(xAxis,rotation);nose.quaternion.copy(q);tmp.copy(pivot).negate().applyQuaternion(q).add(pivot);nose.position.set(tmp.x,tmp.y,tmp.z+slide);}
  const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  function update(s,dt,time){
    if(!visible)return;
    const on=s.ignition,dim=s.dimmer??1;
    const nextSkinMode=s.deckView===1&&!!skin;
    if(nextSkinMode!==skinMode){skinMode=nextSkinMode;drawTimer=1;syncVisibility();}
    if(on&&!lastIgnition)welcome=1.6;lastIgnition=on;welcome-=dt;
    if(lastVolume!==null&&Math.abs(s.volume-lastVolume)>1e-4)volumeShown=1.5;lastVolume=s.volume;volumeShown-=dt;
    if(s.source!==lastSource){lastSource=s.source;if(s.source==='radio')radioSince=performance.now()/1000;}
    if(flipping){flip+=dt/2.4;if(flip>=1){flip=0;flipping=false;}}
    angle+=((s.deckAngle?1:0)-angle)*Math.min(1,dt*4);
    if(flipping){const open=flip<.4?flip/.4:flip<.6?1:1-(flip-.6)/.4;placeNose(bottom,smooth((open-.25)/.75)*1.32,.0095*Math.min(1,open*3));}
    else placeNose(top,-.3*smooth(angle),.007*Math.min(1,angle*2.5));
    const target=-s.volume*Math.PI*4;knob.rotation.z+=(target-knob.rotation.z)*Math.min(1,dt*10);
    for(const key of keys){key.press=Math.max(0,key.press-dt*7);key.mesh.position.z=-.0009*Math.min(1,key.press*2);}
    // Illumination follows the accessory feed and the dash dimmer; the skin tints it.
    const tint=s.deckView===1&&skin?skin.pledit.normal:ALPINE_GLOW;glowColor.set(tint);
    M.alpineKey.emissive.copy(glowColor);M.alpineRubber.emissive.copy(glowColor);M.alpineRubberLight.emissive.copy(glowColor);
    M.alpineKey.emissiveIntensity=on?1.15*dim:0;M.alpineRubber.emissiveIntensity=M.alpineRubberLight.emissiveIntensity=on?.8*dim:0;
    M.alpineLightPipe.color.copy(glowColor).multiplyScalar(on?1.4*dim:.05);
    M.alpineDisplay.color.setScalar(on?dim:1);
    winampMaterial.color.setScalar(on?dim:.22);
    ledTime+=dt;M.alpineLed.color.setRGB(!on&&ledTime%1<.12?1.6:.14,0,0);
    // Analyzer: fast attack, gravity release, slower peaks.
    spectrumSource?.(raw);for(let i=0;i<19;i++){bars[i]=Math.max(on&&!s.muted?raw[i]:0,bars[i]-dt*1.8);peaks[i]=Math.max(bars[i],peaks[i]-dt*.45);}
    scroll+=dt*26;
    drawTimer+=dt;if(drawTimer>.05){drawTimer=0;draw(s,time);}
  }
  function syncVisibility(){
    group.visible=visible;nose.visible=chassis.visible=!skinMode;winamp.visible=skinMode;
    hits.forEach(h=>h.layers.set(visible&&!skinMode?0:31));winampHits.forEach(h=>h.layers.set(visible&&skinMode?0:31));
  }
  function setVisible(v){visible=v;syncVisibility();}
  setVisible(false);
  return{group,update,setVisible,
    setSkin(next){skin=next;drawTimer=1;},setSpectrumSource(fn){spectrumSource=fn;},
    diagnostics:()=>({revision:data.revision,authoring:data.authoring,keys:keys.length,targets:skinMode?winampHits.length:hits.length,skin:skin?.name||null,headUnit:skinMode?'winamp':'alpine',fullSkinWindow:skinMode?[WINAMP_VIEW.width,WINAMP_VIEW.height]:null,flipping,angle:+angle.toFixed(2)})};
}
