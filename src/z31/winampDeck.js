// A separate double-DIN head unit, with native-aspect classic Winamp skinning.
// All transport/sliders use the same action path as the factory stereo and XR.
import * as THREE from 'three/webgpu';
import {cabinScreen} from './cabinDisplays.js';
import {canvasTexture} from './visuals.js';
import {accessoryPower,reception} from './state.js';
import {createDefaultWinampSkin,drawWinampMain,WINAMP_VIEW} from './winampSkin.js';

export function createWinampDeck({parent,targets,hitMaterial,displays}){
  const group=new THREE.Group();group.name='Winamp complete head unit';parent.add(group);
  const width=.236,height=width*WINAMP_VIEW.height/WINAMP_VIEW.width,cy=-.070,z=.040;
  const body=new THREE.Mesh(new THREE.BoxGeometry(.248,.145,.028),new THREE.MeshStandardMaterial({color:0x10121a,roughness:.52,metalness:.25}));
  body.name='Winamp chassis';body.position.set(0,-.085,z-.016);group.add(body);
  const screen=canvasTexture(WINAMP_VIEW.width,WINAMP_VIEW.height);
  screen.texture.minFilter=screen.texture.magFilter=THREE.NearestFilter;screen.texture.generateMipmaps=false;
  const material=cabinScreen(screen.texture,displays);
  const face=new THREE.Mesh(new THREE.PlaneGeometry(width,height),material);face.name='Winamp full faceplate';face.position.set(0,cy,z);group.add(face);
  const playlist=canvasTexture(550,66),playlistMaterial=cabinScreen(playlist.texture,displays);
  const playlistFace=new THREE.Mesh(new THREE.PlaneGeometry(width,.029),playlistMaterial);playlistFace.name='Winamp playlist';playlistFace.position.set(0,-.140,z);group.add(playlistFace);
  const hits=[],playlistHits=[],raw=new Float32Array(19),bars=new Float32Array(19),peaks=new Float32Array(19),defaultSkin=createDefaultWinampSkin();
  let skin=defaultSkin,visible=false,playlistOpen=false,spectrumSource=null,timer=1,scroll=0,radioSeconds=0,lastSource='',pressed=null,pressTime=0;
  function control(action,x,y,w,h,label){
    const hit=new THREE.Mesh(new THREE.BoxGeometry(w/WINAMP_VIEW.width*width,h/WINAMP_VIEW.height*height,.003),hitMaterial);
    hit.position.set(((x+w/2)/WINAMP_VIEW.width-.5)*width,cy+(.5-(y+h/2)/WINAMP_VIEW.height)*height,z+.002);
    hit.userData.action=action;hit.userData.headUnit='winamp';hit.userData.label=label;
    hit.userData.onPress=()=>{pressed=[x,y,w,h];pressTime=.16;timer=1;};
    group.add(hit);targets.push(hit);hits.push(hit);return hit;
  }
  [
    ['trackDown',16,88,23,18,'Previous / rewind'],['winampPlay',39,88,23,18,'Play'],['winampPause',62,88,23,18,'Pause'],
    ['winampStop',85,88,23,18,'Stop'],['trackUp',108,88,22,18,'Next / fast forward'],['swapTape',136,89,22,16,'Load next tape'],
    ['deckSource',6,2,24,12,'Switch tape / radio'],['band',6,106,78,9,'FM / AM radio'],
    ['defeat',219,58,23,12,'Equalizer on / bypass'],['winampPlaylist',242,58,23,12,'Show / hide playlist'],['repeat',210,89,28,15,'Repeat'],
  ].forEach(args=>control(...args));
  // Narrow click zones give sliders absolute values, including center balance and
  // the start/end of a tape, without needing a special mouse-only drag path.
  for(let n=0;n<=10;n++)control(`winampVolume${n}`,107+n*68/11,57,68/11,13,`Volume ${n*10}%`);
  for(let n=0;n<=10;n++)control(`winampBalance${n}`,177+n*38/11,57,38/11,13,`Balance ${n===5?'center':n<5?'left':'right'}`);
  for(let n=0;n<=20;n++)control(`winampSeek${n}`,16+n*248/21,72,248/21,10,`Seek ${n*5}%`);
  for(let n=0;n<2;n++){
    const hit=new THREE.Mesh(new THREE.BoxGeometry(width,.012,.003),hitMaterial);hit.position.set(0,-.134-n*.013,z+.002);
    hit.userData.action=`winampTrack${n}`;hit.userData.headUnit='winamp';hit.userData.label=n?'Play original synth tape':'Play loaded tape';
    group.add(hit);targets.push(hit);playlistHits.push(hit);
  }
  function syncVisibility(){
    group.visible=visible;playlistFace.visible=playlistOpen;
    hits.forEach(h=>h.layers.set(visible?0:31));playlistHits.forEach(h=>h.layers.set(visible&&playlistOpen?0:31));
  }
  function drawPlaylist(s){
    const c=playlist.ctx;c.fillStyle=skin.pledit.normalBG;c.fillRect(0,0,550,66);c.strokeStyle='#858899';c.strokeRect(1,1,548,64);
    c.font='18px monospace';c.textBaseline='middle';
    for(let n=0;n<2;n++){
      if(n===s.tapeIndex){c.fillStyle=skin.pledit.selectedBG;c.fillRect(4,4+n*29,542,28);}
      c.fillStyle=n===s.tapeIndex?skin.pledit.current:skin.pledit.normal;
      c.fillText(`${n+1}. ${n===0?(s.tapeIndex===0?s.tapeName||'Loaded tape':'Loaded tape'):'Original synth tape'}`.slice(0,47),12,19+n*29);
    }
    playlist.texture.needsUpdate=true;
  }
  function update(s,dt){
    if(!visible)return;
    const nextPlaylist=!!s.deckPlaylist;if(nextPlaylist!==playlistOpen){playlistOpen=nextPlaylist;syncVisibility();timer=1;}
    const on=accessoryPower(s),radio=s.source==='radio';if(s.source!==lastSource){lastSource=s.source;radioSeconds=0;}if(on&&radio)radioSeconds+=dt;
    spectrumSource?.(raw);for(let i=0;i<19;i++){bars[i]=Math.max(on&&!s.muted?raw[i]:0,bars[i]-dt*1.8);peaks[i]=Math.max(bars[i],peaks[i]-dt*.45);}
    material.color.setScalar(on?s.dimmer??1:.25);playlistMaterial.color.copy(material.color);
    scroll+=dt*26;pressTime-=dt;if(pressTime<=0&&pressed){pressed=null;timer=1;}
    timer+=dt;if(timer<.05)return;timer=0;
    const rx=radio?reception(s):null;
    const title=radio?`${s.band==='FM'?s.FM.toFixed(1):s.AM} ${s.band} - ${rx.station&&rx.strength>.3?rx.station.name:'no signal'}`:`${s.tapeIndex+1}. ${s.tapeName||'Tape'}`;
    drawWinampMain(screen.ctx,skin,{seconds:radio?radioSeconds:s.tapeTime||0,play:!on||s.tapeEvent==='tapeStop'&&!s.tape&&!radio?'stop':radio||s.tape?'play':'pause',title:`${title}  ***  `,scroll,
      kbps:radio?(s.band==='FM'?128:32):192,khz:radio?(s.band==='FM'?44:22):44,stereo:!radio||(s.band==='FM'&&rx.strength>.45),mono:radio&&(s.band==='AM'||rx.strength<=.45),
      volume:s.volume,balance:s.balance/5,position:!radio&&s.tapeDuration?Math.min(1,(s.tapeTime||0)/s.tapeDuration):null,spectrum:bars,peaks,eq:!s.defeat,pl:playlistOpen,repeat:s.repeat,pressed});
    screen.texture.needsUpdate=true;if(playlistOpen)drawPlaylist(s);
  }
  syncVisibility();
  return {group,update,setVisible(v){visible=!!v;syncVisibility();},setSkin(next){skin=next?{...next,pledit:{...defaultSkin.pledit,...next.pledit},viscolor:next.viscolor||defaultSkin.viscolor}:defaultSkin;timer=1;},setSpectrumSource(fn){spectrumSource=fn;},
    diagnostics:()=>({headUnit:'winamp',skin:skin.name,fullSkinWindow:[WINAMP_VIEW.width,WINAMP_VIEW.height],targets:hits.length+(playlistOpen?playlistHits.length:0),playlist:playlistOpen,visible})};
}
