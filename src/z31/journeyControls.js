import * as THREE from 'three/webgpu';
import {canvasTexture} from './visuals.js';
import {cabinScreen} from './cabinDisplays.js';
import {getListeningConsole} from './listeningConsole.js';

// A physical route selector stays available to controller rays in the headset.
export function createJourneyControls({cockpit,targets,settings,above=null}){
  const display=canvasTexture(768,128),labels={highway:'EXPRESSWAY + COAST',city:'LOCAL HARBOR STREETS',mixed:'ALTERNATE EACH LAP'};
  const console=getListeningConsole(cockpit),slot=console.layout.route;
  const face=new THREE.Mesh(new THREE.PlaneGeometry(slot.width,slot.height),cabinScreen(display.texture,cockpit.displays));
  const parent=console.hinge;
  face.name='Midnight Coast / route selector';
  // The route is the folio's lower label strip, separate from every key ray.
  face.position.set(slot.x,slot.y,.007);
  parent.add(face);
  const hit=new THREE.Mesh(new THREE.BoxGeometry(slot.width,slot.height,.012),new THREE.MeshBasicMaterial({visible:false}));
  hit.position.copy(face.position);hit.position.z+=.006;hit.userData.action='journeyRoute';hit.name='Journey route switch';targets.push(hit);parent.add(hit);
  function draw(){
    const c=display.ctx;c.fillStyle='#0a1012';c.fillRect(0,0,768,128);c.strokeStyle='#9a8051';c.lineWidth=3;c.beginPath();c.moveTo(22,4);c.lineTo(746,4);c.stroke();
    c.fillStyle='#8eaa99';c.font='22px monospace';c.textAlign='left';c.fillText('NEXT TURN / ROUTE',22,36);
    c.fillStyle='#c4c6ae';c.font='30px monospace';c.fillText(labels[settings.values.journeyRoute],22,88);
    c.fillStyle='#8dd7be';c.font='36px Arial';c.textAlign='right';c.fillText('›',740,87);display.texture.needsUpdate=true;
  }
  draw();settings.onChange(key=>{if(key==='journeyRoute')draw();});return{face,hit};
}
