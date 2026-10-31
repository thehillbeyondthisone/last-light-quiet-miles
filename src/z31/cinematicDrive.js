import * as THREE from 'three/webgpu';
import {createDriveWeather,createBodyDynamics} from './driveWeather.js';

export function createCinematicDrive({scene,road,cockpit,cabinLight,pipeline}){
  const weather=createDriveWeather(),body=createBodyDynamics();
  const ambient=[];
  scene.traverse(o=>{if(o.isHemisphereLight){o.intensity=.23;ambient.push(o);}if(o.isDirectionalLight)o.intensity*=.68;});
  scene.environmentIntensity=Math.min(scene.environmentIntensity,.13);
  cabinLight.intensity=.14;

  // Two fixed cookie lights provide the shape of light entering the side glass.
  // No shadow maps or screen passes: the soft mullions live in a tiny light map.
  const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;
  const c=canvas.getContext('2d'),gradient=c.createRadialGradient(32,30,5,32,32,34);
  gradient.addColorStop(0,'#fff');gradient.addColorStop(.65,'#aaa');gradient.addColorStop(1,'#000');
  c.fillStyle=gradient;c.fillRect(0,0,64,64);c.fillStyle='#101010';c.fillRect(19,0,4,64);c.fillRect(0,42,64,4);
  const cookie=new THREE.CanvasTexture(canvas),lamps=[];
  for(const side of [-1,1]){
    const light=new THREE.SpotLight(side<0?0x75c7d8:0xffc18b,0,3.4,.9,.65,2);
    light.name='Cabin / passing window light';light.position.set(side*1.15,1.65,-.25);
    light.target.position.set(-side*.3,.74,-.28);light.map=cookie;
    cockpit.car?.add(light,light.target);lamps.push(light);
  }
  const targetColor=new THREE.Vector3(),cool=new THREE.Vector3(.005,.012,.023),warm=new THREE.Vector3(.029,.014,.006);
  let low=false,lastPulse=-1,mood='city';
  if(pipeline){
    const fog=pipeline.look.uniforms;
    fog.fogNear.value=road.isJourney?110:24;fog.fogFar.value=road.isJourney?1050:175;
    fog.fogEnabled.value=road.isJourney?.22:.25;fog.fogAmount.value=.48;
    pipeline.look.setFogColorFromSrgb(.045,.075,.11);
  }
  function update(s,dt,time){
    weather.update(s,dt,time);
    const covered=!!s.roadCovered,coast=/coast|waterfront|bay|harbor/i.test(s.roadZone||'');
    mood=covered?'tunnel':coast?'coast':'city';s.journeyMood=mood;
    const motion=body.update(s,dt,time);
    if(cockpit.car){cockpit.car.rotation.x=motion.pitch;cockpit.car.rotation.z=motion.roll;cockpit.car.position.y=motion.heave;}
    const passing=.5+.5*Math.sin((s.travel||0)*.18);
    lamps.forEach((lamp,i)=>{
      const wave=i?passing:1-passing;
      lamp.intensity+=( (low?0:covered?.42:wave*wave*.7)-lamp.intensity)*(1-Math.exp(-dt*6));
      lamp.target.position.z=-.45+Math.sin((s.travel||0)*.09+i)*.55;
    });
    cabinLight.intensity=s.ignition?.11:.035;
    ambient.forEach(light=>{light.intensity+=( (covered?.075:coast?.17:.23)-light.intensity)*(1-Math.exp(-dt*3));});
    if(pipeline){
      targetColor.copy(covered?warm:cool);
      pipeline.look.uniforms.fogColor.value.lerp(targetColor,1-Math.exp(-dt*.8));
    }
    s.roadHaptic=motion.roadPulse;
    if(time-lastPulse>.15&&motion.roadPulse>.075){lastPulse=time;return motion.roadPulse;}
    return 0;
  }
  return{update,setQuality:value=>{low=!!value;},weather,body,
    diagnostics:()=>({mood,weather:weather.diagnostics(),body:body.diagnostics(),windowLights:lamps.length,passes:0,low})};
}
