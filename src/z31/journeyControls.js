import * as THREE from 'three/webgpu';
import {canvasTexture} from './visuals.js';

// A physical route selector stays available to controller rays in the headset.
export function createJourneyControls({cockpit,targets,settings,above=null}){
  const display=canvasTexture(768,128),labels={highway:'EXPRESSWAY + COAST',city:'LOCAL HARBOR STREETS',mixed:'ALTERNATE EACH LAP'};
  const face=new THREE.Mesh(new THREE.PlaneGeometry(.28,.047),new THREE.MeshBasicMaterial({map:display.texture,toneMapped:false}));
  const parent=cockpit.accessoryMount||cockpit.car;
  face.name='Midnight Coast / route selector';
  // The vibe panel grows down as controls are added. Leave a real gap below
  // its housing so the route switch never intercepts a bottom-row volume ray.
  const bottom=above?.parent===parent?above.userData.accessoryBottom:null;
  const y=Number.isFinite(bottom)?Math.min(-.23,bottom-.038):-.23;
  if(cockpit.accessoryMount)face.position.set(0,y,.004);else face.position.set(.54,.68,-.52);
  parent.add(face);
  const hit=new THREE.Mesh(new THREE.BoxGeometry(.28,.047,.012),new THREE.MeshBasicMaterial({visible:false}));
  hit.position.copy(face.position);hit.position.z+=.006;hit.userData.action='journeyRoute';hit.name='Journey route switch';targets.push(hit);parent.add(hit);
  function draw(){
    const c=display.ctx;c.fillStyle='#102027';c.fillRect(0,0,768,128);c.strokeStyle='#52756e';c.lineWidth=4;c.strokeRect(3,3,762,122);
    c.fillStyle='#91afa6';c.font='22px Arial';c.textAlign='left';c.fillText('ROUTE  /  NEXT JUNCTION',22,36);
    c.fillStyle='#d2e7cb';c.font='32px Arial';c.fillText(labels[settings.values.journeyRoute],22,88);
    c.fillStyle='#8dd7be';c.font='36px Arial';c.textAlign='right';c.fillText('›',740,87);display.texture.needsUpdate=true;
  }
  draw();settings.onChange(key=>{if(key==='journeyRoute')draw();});return{face,hit};
}
