import * as THREE from 'three/webgpu';
import {canvasTexture} from './visuals.js';
import {SETTINGS_SCHEMA} from './vibeSettings.js';
import {getListeningConsole} from './listeningConsole.js';

// The same actions are available on the desktop and on a small cabin accessory for VR.
export function createVibeControls({cockpit,targets,activate,state,echoCity=null,milkdrop=null,settings=null,notify=()=>{},dmtAvailable=false,isAudible=null}){
  const ids=['beatVisuals','tempoCruise','neonCabin',...(echoCity?['echoCity','sendEcho']:[]),...(milkdrop?['milkdrop']:[]),...(dmtAvailable?['dmtMode','dmtAudio']:[])];
  const tuneItems=SETTINGS_SCHEMA.find(s=>s.section==='Echo City').items.filter(item=>item.key!=='echoCity');
  const buttons=[...ids,...(milkdrop?['milkdropPrev','milkdropNext']:[]),...(echoCity&&settings?['echoTune','echoLess','echoMore']:[]),...(dmtAvailable?['dmtQuieter','dmtLouder']:[])];
  const columns=3,rows=Math.ceil(buttons.length/columns),width=600,height=600,header=54,cellWidth=width/columns,cellHeight=(height-header)/rows;
  const inputs=['#vibe-beats','#vibe-tempo','#vibe-neon'].map(id=>document.querySelector(id));
  const track=document.querySelector('#vibe-track'),status=document.querySelector('#vibe-status');
  inputs.forEach((input,i)=>input.addEventListener('change',()=>activate(ids[i])));
  const indicators=[];
  let panel=null,lastText='',lastUpdate=-1,tuneIndex=0,print=null,lastTuning='',console=null,lastConsoleTime=0;
  function tuningText(){const item=tuneItems[tuneIndex],value=settings?.values[item.key];return item.type==='select'?`ECHO / ${value}`:item.type==='checkbox'?`${item.label} / ${value?'ON':'OFF'}`:`${item.label} / ${Number(value).toFixed(item.step<.1?2:1)} ${item.unit||''}`;}
  function drawPanel(){
    if(!print)return;
    const ctx=print.ctx,w=width,h=height;
    ctx.fillStyle='#0a1012';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#9a8051';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(16,8);ctx.lineTo(w-16,8);ctx.moveTo(16,h-8);ctx.lineTo(w-16,h-8);ctx.stroke();
    ctx.fillStyle='#bfc4ae';ctx.font='20px monospace';ctx.textAlign='center';ctx.fillText(echoCity&&settings?tuningText():'SOUND / ATMOSPHERE',w/2,35,w-32);
    const labels={beatVisuals:'MUSIC',tempoCruise:'TEMPO',neonCabin:'NEON',echoCity:'ECHO',sendEcho:'SEND',milkdrop:'MILK',milkdropPrev:'◀ MILK',milkdropNext:'MILK ▶',echoTune:'TUNE →',echoLess:'−',echoMore:'+',dmtMode:'VISION',dmtAudio:`6 Hz · ${settings?.values.dmtAudioVolume??40}%`,dmtQuieter:'VOL −',dmtLouder:'VOL +'};
    buttons.forEach((id,i)=>{const x=i%columns*cellWidth,y=header+Math.floor(i/columns)*cellHeight;ctx.strokeStyle='#273a35';ctx.beginPath();ctx.moveTo(x+14,y+cellHeight-12);ctx.lineTo(x+cellWidth-14,y+cellHeight-12);ctx.stroke();ctx.fillStyle='#b9cec1';ctx.font='24px monospace';ctx.fillText(labels[id],x+cellWidth/2,y+cellHeight/2+6,cellWidth-24);});
    print.texture.needsUpdate=true;
  }
  if(cockpit.car){
    console=getListeningConsole(cockpit);const slot=console.layout.keys;
    panel=new THREE.Group();panel.name='Vibe mode accessory';
    console.hinge.add(panel);panel.position.set(slot.x,slot.y,.006);
    print=canvasTexture(width,height);drawPanel();
    const panelWidth=slot.width,panelHeight=slot.height;
    panel.userData.accessoryBottom=panel.position.y-panelHeight/2-.004;
    const face=new THREE.Mesh(new THREE.PlaneGeometry(panelWidth,panelHeight),new THREE.MeshBasicMaterial({map:print.texture,toneMapped:false}));
    panel.add(face);
    const back=new THREE.Mesh(new THREE.BoxGeometry(panelWidth+.008,panelHeight+.008,.022),new THREE.MeshBasicMaterial({color:0x080f12}));back.position.z=-.012;panel.add(back);
    const hitMaterial=new THREE.MeshBasicMaterial({visible:false});
    buttons.forEach((id,i)=>{
      const x=(i%columns-1)*panelWidth/columns,y=panelHeight/2-(header+(Math.floor(i/columns)+.5)*cellHeight)/height*panelHeight;
      const hit=new THREE.Mesh(new THREE.BoxGeometry(panelWidth/columns-.008,Math.max(.022,cellHeight/height*panelHeight-.005),.008),hitMaterial);
      hit.position.set(x,y,.005);hit.userData.action=id;hit.name=`Vibe ${id} switch`;targets.push(hit);panel.add(hit);
      if(!ids.includes(id))return;
      const material=new THREE.MeshBasicMaterial({color:0x27433a,toneMapped:false});
      const led=new THREE.Mesh(new THREE.PlaneGeometry(.018,.0018),material);led.position.set(x,y-.009,.006);panel.add(led);indicators.push(material);
    });
    panel.userData.collisionHeightIgnore=true;
  }
  function handleAction(id){
    if(!settings||!echoCity||!['echoTune','echoLess','echoMore'].includes(id))return false;
    if(id==='echoTune')tuneIndex=(tuneIndex+1)%tuneItems.length;
    else{
      const item=tuneItems[tuneIndex],sign=id==='echoMore'?1:-1;
      if(item.type==='select'){
        const choices=item.options.map(([v])=>v).filter(v=>v!=='custom'),index=choices.indexOf(settings.values[item.key]);
        settings.set(item.key,index<0?choices[sign>0?0:choices.length-1]:choices[(index+sign+choices.length)%choices.length]);
      }else if(item.type==='checkbox')settings.set(item.key,!settings.values[item.key]);
      else settings.set(item.key,Number((settings.values[item.key]+sign*item.step).toFixed(3)));
    }
    drawPanel();notify(tuningText());return true;
  }
  function update(frame,drive,time=0,force=false){
    if(!milkdrop)console?.update(state,Math.max(0,Math.min(.1,time-lastConsoleTime)));
    lastConsoleTime=time;
    const tuneLabel=`${settings&&echoCity?tuningText():''}:${settings?.values.dmtAudioVolume}`;if(tuneLabel!==lastTuning){lastTuning=tuneLabel;drawPanel();}
    // LED pulses share the media beat clock, including pause/seek; no camera motion.
    indicators.forEach((material,i)=>{
      const id=ids[i],on=id==='sendEcho'?echoCity?.diagnostics().activePhrases>0:id==='dmtMode'?settings?.values.dmtMode:id==='dmtAudio'?settings?.values.dmtMode&&settings.values.dmtAudio&&settings.values.dmtAudioVolume>0&&!state.muted:!!state[id],pulse=i===0&&on&&frame.playing?frame.beat*.45:0;
      material.color.setRGB(on?.26+pulse:.035,on?.68+pulse*.3:.09,on?.44+pulse*.2:.06);
    });
    if(!force&&time-lastUpdate<.2&&lastUpdate>=0)return;lastUpdate=time;
    inputs.forEach((input,i)=>input.checked=!!state[ids[i]]);
    const label=state.source==='radio'||state.tapeIndex!==0?'Live music · spectrum':frame.status==='analyzing'?'Live spectrum · analyzing tape…':frame.bpm?`${Math.round(frame.bpm)} BPM · ${Math.round(frame.confidence*100)}% confidence`:frame.status==='error'||frame.status==='unavailable'?'Live spectrum · no beat grid':'Ready for tape or radio';
    if(track.textContent!==label)track.textContent=label;
    let text;
    if(drive.tempoCruise)text=drive.active?`Tempo cruise · ${Math.round(drive.targetSpeed)} km/h. Pedals take over.`:drive.message;
    else if(drive.status==='pedal-override')text='Pedal override · tempo cruise cancelled. Re-enable it when ready.';
    else if(drive.status==='collision')text='Contact · tempo cruise cancelled. Re-enable it after clearing the road.';
    else if(drive.beatVisuals){
      const audible=isAudible?isAudible():!state.muted&&(state.volume??1)>0&&(state.source==='radio'||state.tape);
      text=audible?frame.status==='analyzing'?'Live frequencies are active while the tape beat grid is analyzed.':'Bass, melody and treble drive the city and MilkDrop. Tempo cruise is off.':'Play tape or radio for music visuals.';
    }
    else text='Music options are independent. Play the tape and engage Cruise for tempo speed. Pedals cancel it.';
    if(text!==lastText){status.textContent=text;lastText=text;}
  }
  return{update,panel,handleAction};
}
