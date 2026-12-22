import * as THREE from 'three/webgpu';
import {createDriveWeather,createBodyDynamics} from './driveWeather.js';
import {accessoryPower} from './state.js';

export function createCinematicDrive({scene,road,cockpit,cabinLight,pipeline,neonCabin}){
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
  const stock=cabinLight.color.clone(),gold=new THREE.Color(0xff994e),coastal=new THREE.Color(0x80c9ff);
  const orchid=new THREE.Color(0xff91c4),smokeColor=new THREE.Color(),wash=new THREE.Color();
  let low=false,lastPulse=-1,mood='city';
  if(pipeline){
    const fog=pipeline.look.uniforms;
    const openRoad=road.isJourney||road.isYokohama;
    fog.fogNear.value=openRoad?110:24;fog.fogFar.value=openRoad?1050:175;
    fog.fogEnabled.value=openRoad?.22:.25;fog.fogAmount.value=.48;
    pipeline.look.setFogColorFromSrgb(.045,.075,.11);
  }
  function update(s,dt,time){
    weather.update(s,dt,time);
    const covered=!!s.roadCovered,coast=/coast|waterfront|bay|harbor/i.test(s.roadZone||'');
    mood=covered?'tunnel':coast?'coast':'city';s.journeyMood=mood;
    const motion=body.update(s,dt,time);
    // Shift load transfer and the two axle strikes move the body only. The
    // camera and XR reference space stay independent of the suspension.
    const shift=s.shiftPulse||0,joint=s.jointPulse||0;
    if(cockpit.car){
      cockpit.car.rotation.x=motion.pitch-shift*.0025+(s.jointPitch||0)*.0015;
      cockpit.car.rotation.z=motion.roll;
      cockpit.car.position.y=motion.heave+joint*.002;
    }
    // Reuse the sign and headlight sampler. As a source passes a window its
    // cookie travels from the forward dash to the near edge of the seat.
    const response=1-Math.exp(-dt*14);
    lamps.forEach((lamp,i)=>{
      const source=low?null:neonCabin?.windowLight(i);
      const level=source?.power??0;
      if(level>0){
        lamp.color.lerp(source.color,response);
        lamp.target.position.z+=(source.aimZ-lamp.target.position.z)*response;
      }
      lamp.intensity+=(.85*(1-Math.exp(-6*level))-lamp.intensity)*response;
      if(lamp.intensity<.00001)lamp.intensity=0;
    });
    const mix=s.nightMix;
    cabinLight.intensity=s.ignition?.11:accessoryPower(s)?.092:.035;
    if(mix){
      // Sodium from the tunnel falls away as blue light comes in through the
      // roof. The stereo still lights the passenger side with the engine off.
      const warmth=Math.min(1,mix.tunnel*.87+mix.cannabis+mix.afterglow*.32);
      const color=cabinLight.color.copy(stock).lerp(coastal,Math.min(1,.42*mix.exit+.6*mix.bay))
        .lerp(gold,warmth).lerp(orchid,mix.lsd*(.55+.45*Math.sin(mix.clock*.39)));
      cabinLight.intensity+=.046*mix.tunnel+.032*mix.exit+.028*mix.phrase+
        (.13+.04*mix.pulse)*mix.cannabis+.06*mix.afterglow+.045*mix.lsd;
      // Same side-window cookies tint each airborne puff, including near the
      // passenger glass. This is a colour reading, never a new scene light.
      smokeColor.setRGB(.51,.56,.63).lerp(color,.28);
      for(const lamp of lamps)smokeColor.add(wash.copy(lamp.color).multiplyScalar(lamp.intensity*.83));
      s.smokeLight=smokeColor.getHex();
    }
    ambient.forEach(light=>{light.intensity+=( (covered?.075:coast?.17:.23)-light.intensity)*(1-Math.exp(-dt*3));});
    if(pipeline){
      targetColor.copy(covered?warm:cool);
      pipeline.look.uniforms.fogColor.value.lerp(targetColor,1-Math.exp(-dt*.8));
    }
    s.roadHaptic=Math.max(motion.roadPulse,.20*joint,.10*Math.abs(shift));
    if(time-lastPulse>.15&&s.roadHaptic>.075){lastPulse=time;return s.roadHaptic;}
    return 0;
  }
  return{update,setQuality:value=>{low=!!value;},weather,body,
    diagnostics:()=>({mood,weather:weather.diagnostics(),body:body.diagnostics(),windowLights:lamps.length,passes:0,low})};
}
