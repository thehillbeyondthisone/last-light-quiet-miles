import * as THREE from 'three/webgpu';
import {canvasTexture} from './visuals.js';

// The same actions are available on the desktop and on a small cabin accessory for VR.
export function createVibeControls({cockpit,targets,activate,state,echoCity=null}){
  const ids=['beatVisuals','tempoCruise','neonCabin',...(echoCity?['echoCity','sendEcho']:[])];
  const width=ids.length*256;
  const inputs=['#vibe-beats','#vibe-tempo','#vibe-neon'].map(id=>document.querySelector(id));
  const track=document.querySelector('#vibe-track'),status=document.querySelector('#vibe-status');
  inputs.forEach((input,i)=>input.addEventListener('change',()=>activate(ids[i])));
  const indicators=[];
  let panel=null,lastText='',lastUpdate=-1;
  if(cockpit.car){
    panel=new THREE.Group();panel.name='Vibe mode accessory';
    panel.position.set(.30,1.043,-.63);cockpit.car.add(panel);
    const print=canvasTexture(width,192,(ctx,w,h)=>{
      ctx.fillStyle='#101b20';ctx.fillRect(0,0,w,h);
      ctx.strokeStyle='#53686b';ctx.lineWidth=3;ctx.strokeRect(2,2,w-4,h-4);
      ctx.fillStyle='#b5a484';ctx.font='25px Arial';ctx.textAlign='center';ctx.fillText('V I B E',w/2,39);
      ['BEATS','TEMPO','NEON','ECHO','SEND'].slice(0,ids.length).forEach((label,i)=>{
        ctx.strokeStyle='#31484c';ctx.strokeRect(i*256+15,63,226,110);
        ctx.fillStyle='#c0d8cf';ctx.font='31px Arial';ctx.fillText(label,i*256+128,111);
      });
    });
    const face=new THREE.Mesh(new THREE.PlaneGeometry(ids.length*.094,.0705),new THREE.MeshBasicMaterial({map:print.texture,toneMapped:false}));
    panel.add(face);
    const hitMaterial=new THREE.MeshBasicMaterial({visible:false});
    ids.forEach((id,i)=>{
      const x=(i-(ids.length-1)/2)*.094;
      const hit=new THREE.Mesh(new THREE.BoxGeometry(.086,.040,.008),hitMaterial);
      hit.position.set(x,-.008,.005);hit.userData.action=id;hit.name=`Vibe ${id} switch`;targets.push(hit);panel.add(hit);
      const material=new THREE.MeshBasicMaterial({color:0x27433a,toneMapped:false});
      const led=new THREE.Mesh(new THREE.PlaneGeometry(.026,.003),material);led.position.set(x,-.021,.006);panel.add(led);indicators.push(material);
    });
  }
  function update(frame,drive,time=0,force=false){
    // LED pulses share the media beat clock, including pause/seek; no camera motion.
    indicators.forEach((material,i)=>{
      const on=i===4?echoCity?.diagnostics().activePhrases>0:!!state[ids[i]],pulse=i===0&&on&&frame.playing?frame.beat*.45:0;
      material.color.setRGB(on?.26+pulse:.035,on?.68+pulse*.3:.09,on?.44+pulse*.2:.06);
    });
    if(!force&&time-lastUpdate<.2&&lastUpdate>=0)return;lastUpdate=time;
    inputs.forEach((input,i)=>input.checked=!!state[ids[i]]);
    const label=frame.status==='analyzing'?'Analyzing local tape…':frame.bpm?`${Math.round(frame.bpm)} BPM · ${Math.round(frame.confidence*100)}% confidence`:frame.status==='error'?'Analysis unavailable':frame.status==='unavailable'?'No steady beat found':'Local song analysis';
    if(track.textContent!==label)track.textContent=label;
    let text;
    if(drive.tempoCruise)text=drive.active?`Tempo cruise · ${Math.round(drive.targetSpeed)} km/h. Pedals take over.`:drive.message;
    else if(drive.status==='pedal-override')text='Pedal override · tempo cruise cancelled. Re-enable it when ready.';
    else if(drive.status==='collision')text='Contact · tempo cruise cancelled. Re-enable it after clearing the road.';
    else if(drive.beatVisuals)text=frame.status==='analyzing'?'Analyzing your tape locally. Playback can continue.':frame.status==='unavailable'||frame.status==='error'?'Use a local tape with a steady beat.':frame.playing?'Beat visuals follow your tape. Tempo cruise is off.':'Play the tape with the ignition on for beat visuals.';
    else text='Music options are independent. Play the tape and engage Cruise for tempo speed. Pedals cancel it.';
    if(text!==lastText){status.textContent=text;lastText=text;}
  }
  return{update,panel};
}
