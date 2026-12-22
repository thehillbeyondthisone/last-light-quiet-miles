import test from 'node:test';import assert from 'node:assert/strict';
import {createState,action,tick,reception,MAX_YAW_RATE,MAX_REVERSE,speedReading,cruiseReadout} from '../src/z31/state.js';
import {driveSoundMix} from '../src/z31/driveSoundscape.js';
import {createEngineAudio,engineSampleMix} from '../src/z31/engineAudio.js';
import {recenterTransform} from '../src/z31/xr.js';import {roadCurve,wrapRoad} from '../src/z31/road.js';import * as THREE from 'three';
test('ignition interlock, cruise acceleration and immediate parking',()=>{const s=createState();action(s,'cruise');assert.equal(s.cruise,false);action(s,'ignition');action(s,'cruise');for(let i=0;i<600;i++)tick(s,1/90);assert.ok(s.speed>54&&s.speed<=55);assert.ok(s.travel>60);action(s,'park');assert.equal(s.speed,0);const t=s.travel;tick(s,1/90);assert.equal(s.travel,t);});
test('power off disables cruise and decelerates',()=>{const s=createState();s.speed=55;s.ignition=true;s.cruise=true;action(s,'ignition');assert.equal(s.cruise,false);for(let i=0;i<200;i++)tick(s,1/90);assert.equal(s.speed,0);assert.equal(s.rpm,0);});
test('adjustable cruise is bounded, does not start a parked car and holds dashboard km/h',()=>{
  const s=createState();action(s,'cruiseUp');assert.equal(s.targetSpeed,60);
  assert.equal(s.ignition,false);assert.equal(s.gear,'P');assert.equal(s.cruise,false);assert.equal(s.speed,0);
  action(s,'ignition');action(s,'cruise');
  for(let i=0;i<900;i++)tick(s,1/60);
  assert.equal(speedReading(s.speed),60);assert.match(cruiseReadout(s),/target 60 km\/h · holding/);
  action(s,'cruiseDown');for(let i=0;i<900;i++)tick(s,1/60);
  assert.equal(speedReading(s.speed),55);assert.equal(s.cruise,true);
  assert.match(cruiseReadout(s,{active:true,speedLimit:40}),/target 55 km\/h · route limit 40 km\/h/);
  for(let i=0;i<30;i++)action(s,'cruiseDown');assert.equal(s.targetSpeed,30);
  for(let i=0;i<30;i++)action(s,'cruiseUp');assert.equal(s.targetSpeed,95);
  action(s,'cruiseCancel');action(s,'cruiseDown');assert.equal(s.cruise,false);
  action(s,'cruise');assert.equal(s.targetSpeed,90);
});
test('cruise guide slows for corners without replacing the selected target or taking pedal control',()=>{
  const s=createState();action(s,'ignition');action(s,'cruise');s.speed=55;
  for(let i=0;i<120;i++)tick(s,1/60,{cruiseSpeedLimit:18});
  assert.equal(s.speed,18);assert.equal(s.targetSpeed,55);assert.equal(s.cruise,true);
  for(let i=0;i<180;i++)tick(s,1/60);
  assert.ok(s.speed>50,'resumes the selected target after the bend');
  tick(s,1/60,{throttle:1,cruiseSpeedLimit:0});assert.equal(s.cruise,false);assert.ok(s.speed>50,'pedal remains authoritative');
});
test('kinematic steering turns the route pose and respects the yaw-rate cap',()=>{const s=createState();s.ignition=true;s.parked=false;s.speed=30;for(let i=0;i<120;i++)tick(s,1/60,{throttle:.0001,steer:-1});assert.ok(s.heading>0,'left steer turns left');assert.ok(s.heading<=MAX_YAW_RATE*2+1e-9);assert.ok(s.z<0&&s.x<0,'moves forward (-Z) and drifts left');const h=s.heading;for(let i=0;i<120;i++)tick(s,1/60,{throttle:.0001,steer:1});assert.ok(s.heading<h,'right steer turns right');});
test('reverse after stopping, blocked footprint stops or slides',()=>{const s=createState();s.ignition=true;for(let i=0;i<120;i++)tick(s,1/60,{throttle:-1});assert.ok(s.speed<0&&s.speed>=-MAX_REVERSE);assert.ok(s.z>0,'reversing moves +Z');
  const wall={footprintFree:(x,z)=>z>-5};const f=createState();f.ignition=true;f.cruise=true;f.parked=false;f.speed=40;for(let i=0;i<600;i++)tick(f,1/60,{},wall);assert.equal(f.speed,0);assert.ok(f.z>-5&&f.z<-4);assert.equal(f.cruise,false);
  const side={footprintFree:(x,z)=>x>-1};const g=createState();g.ignition=true;g.parked=false;g.speed=20;g.heading=.3;for(let i=0;i<60;i++)tick(g,1/60,{throttle:.0001},side);assert.ok(g.x>-1&&g.z<-1,'slides along a side wall');assert.ok(g.speed<20);});
test('speed, steering and volume remain bounded',()=>{const s=createState();s.ignition=true;for(let i=0;i<5000;i++)tick(s,1/60,{throttle:1,steer:1});assert.equal(s.speed,95);assert.ok(s.lane<=.8);for(let i=0;i<50;i++)action(s,'volUp');assert.equal(s.volume,1);for(let i=0;i<50;i++)action(s,'volDown');assert.equal(s.volume,0);});
test('lights, wipers and fan cycle through physical switch positions',()=>{const s=createState();for(let i=0;i<3;i++)action(s,'lights');assert.equal(s.lights,1);for(let i=0;i<3;i++)action(s,'wipers');assert.equal(s.wipers,0);for(let i=0;i<4;i++)action(s,'fan');assert.equal(s.fan,0);});
test('selector: interlocks, auto-shift from the pedals, lower gears hold speed',()=>{const s=createState();s.ignition=true;for(let i=0;i<60;i++)tick(s,1/60,{throttle:1});assert.equal(s.gear,'D');assert.match(action(s,'gearR'),/Stop/);assert.equal(s.gear,'D');
  action(s,'gear1');for(let i=0;i<600;i++)tick(s,1/60,{throttle:1});assert.ok(s.speed<=30.01&&s.speed>25);action(s,'park');assert.equal(s.gear,'P');assert.equal(s.parked,true);
  for(let i=0;i<60;i++)tick(s,1/60,{throttle:-1});assert.equal(s.gear,'R');assert.ok(s.speed<0);action(s,'gearN');const v=s.speed;for(let i=0;i<60;i++)tick(s,1/60,{throttle:1});assert.equal(s.gear,'N');assert.ok(Math.abs(s.speed)<=Math.abs(v));});
test('cruise SET, CANCEL and RESUME',()=>{const s=createState();s.ignition=true;s.parked=false;s.gear='D';s.speed=48;assert.equal(action(s,'cruiseSet'),undefined);assert.equal(s.targetSpeed,48);action(s,'cruiseCancel');assert.equal(s.cruise,false);assert.equal(s.gear,'D');action(s,'cruise');assert.equal(s.cruise,true);s.speed=10;assert.match(action(s,'cruiseSet'),/above 30/);});
test('windshield condensation: builds with recirculation, cleared by fan, demist and open glass',()=>{const run=(setup,seconds=60)=>{const s=createState();s.ignition=true;s.coolant=1;s.fog=.3;setup(s);for(let i=0;i<seconds*30;i++)tick(s,1/30);return s.fog;};
  const still=run(s=>{s.fan=0;s.recirc=true;}),fan=run(s=>{s.fan=3;}),demist=run(s=>{action(s,'defrost');}),open=run(s=>{s.fan=0;s.window=true;s.windowDriver=true;});
  assert.ok(still>.4,'fogs up '+still);assert.ok(fan<.3,'fan clears '+fan);assert.ok(demist<fan,'demist clears faster '+demist);assert.ok(open<still,'open windows help '+open);
  const auto=createState();auto.ignition=true;auto.fog=.5;action(auto,'climateAuto');tick(auto,1/30);assert.ok(auto.defrost&&auto.fan>=2);});
test('engine gauges and fuel economy respond to driving',()=>{const s=createState();s.ignition=true;const fuel=s.fuel;for(let i=0;i<600;i++)tick(s,1/60,{throttle:.5});assert.ok(s.coolant>0&&s.fuel<fuel&&s.oil>.3&&s.volts>13.5);assert.ok(s.odometer>createState().odometer);for(let i=0;i<300;i++)tick(s,1/60);assert.ok(s.mpg>5&&s.mpg<99);});
test('radio tuning, seek and DX reception',()=>{const s=createState();action(s,'band');assert.equal(s.source,'radio');action(s,'seek');assert.equal(s.FM,101.9);assert.equal(reception(s).station.name,'CITY NEWS');assert.ok(reception(s).strength>.6);
  s.FM=104.9;action(s,'seek');assert.equal(s.FM,88.3,'weak station skipped without DX');s.FM=104.9;action(s,'dx');action(s,'seek');assert.equal(s.FM,106.5);
  action(s,'band');assert.equal(s.band,'AM');action(s,'tuneUp');assert.equal(s.AM,770);});
test('Winamp transport is idempotent and stop does not eject the selected tape',()=>{
  const s=createState();action(s,'winampTrack1');assert.equal(s.tapeIndex,1);assert.equal(s.tape,true);
  action(s,'winampPlay');action(s,'winampPlay');assert.equal(s.tape,true);
  action(s,'winampPause');action(s,'winampPause');assert.equal(s.tape,false);
  action(s,'winampStop');action(s,'winampStop');assert.equal(s.tapeIndex,1);assert.equal(s.tapeEvent,'tapeStop');assert.equal(s.tape,false);
  action(s,'winampSeek15');assert.equal(s.tapeSeekPosition,.75);assert.equal(s.tapeEvent,'tapeSeek');assert.equal(s.tape,false);
  action(s,'winampBalance5');assert.equal(s.balance,0);action(s,'winampVolume0');assert.equal(s.volume,0);action(s,'winampVolume10');assert.equal(s.volume,1);
  action(s,'winampPlaylist');assert.equal(s.deckPlaylist,true);
});
test('doors: locks and speed interlock',()=>{const s=createState();action(s,'locked');assert.match(action(s,'doorL'),/locked/);action(s,'locked');s.speed=30;assert.match(action(s,'doorR'),/Slow/);s.speed=0;action(s,'doorR');assert.equal(s.doorR,true);});
test('recenter cancels yaw and places arbitrary tracked head at seat in meters',()=>{const seat=new THREE.Vector3(-.36,1.15,.36),head={x:.3,y:1.6,z:-.2};const t=recenterTransform(head,.9,seat);const placed=new THREE.Vector3(head.x,head.y,head.z).applyQuaternion(t.rotation).add(t.position);assert.ok(placed.distanceTo(seat)<1e-10);const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),.9);q.premultiply(t.rotation);assert.ok(q.angleTo(new THREE.Quaternion())<1e-7);});
test('384 meter route and wrap are periodic at repeated segments',()=>{for(let z=-900;z<900;z+=17){assert.ok(wrapRoad(z)>=-366&&wrapRoad(z)<18);assert.ok(Math.abs(wrapRoad(z)-wrapRoad(z+384))<1e-8);assert.ok(Math.abs(roadCurve(z)-roadCurve(z+384))<1e-8);}});

test('cruise readout explains the applied route limit and clears it on manual control',()=>{const s=createState();action(s,'ignition');action(s,'cruise');s.targetSpeed=95;s.speed=44;tick(s,1/60,{cruiseSpeedLimit:44});assert.match(cruiseReadout(s),/target 95.*route limit 44/);assert.equal(speedReading(s.speed),44);tick(s,1/60,{throttle:1});assert.equal(s.cruiseSpeedLimit,null);assert.match(cruiseReadout(s),/Cruise off/);});

test('automatic upshifts briefly unload and drop revs without changing speed or selector',()=>{
  function run(throttle,hz){
    const s=createState(),shifts=[];
    action(s,'ignition');
    for(let i=0;i<12*hz;i++){
      const {speed,rpm,autoGear}=s;
      tick(s,1/hz,{throttle});
      assert.equal(s.gear,'D');
      assert.equal(s.speed,Math.min(95,speed+throttle*22/hz));
      assert.ok(s.rpm>=780&&s.rpm<=6500&&s.engineLoad>=0&&s.engineLoad<=1);
      if(autoGear&&s.autoGear!==autoGear){
        assert.equal(s.autoGear,autoGear+1);
        assert.ok(s.shiftPulse>0);
        shifts.push({speed:s.speed,rpm,frame:i});
      }
      const shift=shifts.at(-1);
      if(shift&&i-shift.frame===Math.round(hz*.18)){
        assert.ok(s.rpm<shift.rpm-200);
        assert.ok(s.engineLoad<throttle*.85);
      }
    }
    assert.equal(s.autoGear,4);
    assert.equal(s.shiftPulse,0);
    return shifts.map(shift=>shift.speed);
  }
  const heavy=run(1,60),light=run(.4,60),slowFrames=run(1,20);
  assert.equal(heavy.length,3);
  heavy.forEach((speed,i)=>{
    assert.ok(speed>light[i]+8,'harder acceleration holds the gear longer');
    assert.ok(Math.abs(speed-slowFrames[i])<1.2,'shift points stay consistent at 20 Hz');
  });
});

test('cruise responds to a bridge grade, corner limit and kickdown through the audio mix',()=>{
  const s=Object.assign(createState(),{ignition:true,parked:false,gear:'D',speed:55,cruise:true});
  function hold(roadPitch,input={}){
    s.roadPitch=roadPitch;
    for(let i=0;i<60;i++)tick(s,1/60,input);
    const mix=driveSoundMix(s);
    assert.equal(mix.load,s.engineLoad);
    return engineSampleMix(mix);
  }
  const flat=hold(0),uphill=hold(.06),downhill=hold(-.06);
  assert.ok(uphill.cutoff>flat.cutoff&&downhill.cutoff<flat.cutoff);
  assert.equal(s.speed,55);
  assert.equal(s.throttle,0);
  assert.equal(s.autoGear,3);
  const before=hold(0);
  tick(s,1/60,{throttle:1});
  assert.equal(s.cruise,false);
  assert.equal(s.autoGear,2);
  assert.ok(s.shiftPulse<0);
  for(let i=0;i<15;i++)tick(s,1/60,{throttle:1});
  assert.ok(engineSampleMix(driveSoundMix(s)).accelerationRate>before.accelerationRate);
  action(s,'cruise');
  const braking=hold(0,{cruiseSpeedLimit:18});
  assert.ok(s.engineLoad<.01&&braking.cutoff<flat.cutoff);
  assert.equal(s.targetSpeed,55);
});

test('lower ranges, neutral, reverse, park and key off keep their own rev behavior',()=>{
  const s=createState();
  action(s,'ignition');
  for(const [selector,gear,speed] of [['1',1,30],['2',2,60]]){
    action(s,'gear'+selector);
    for(let i=0;i<180;i++)tick(s,1/60,{throttle:1});
    assert.equal(s.autoGear,gear);
    assert.equal(s.speed,speed);
  }
  action(s,'park');
  for(let i=0;i<90;i++)tick(s,1/60);
  assert.ok(Math.abs(s.rpm-780)<1);
  action(s,'gearN');
  for(let i=0;i<60;i++)tick(s,1/60,{throttle:1});
  assert.equal(s.autoGear,0);
  assert.ok(s.rpm>3000&&s.speed===0);
  action(s,'gearR');
  for(let i=0;i<60;i++)tick(s,1/60,{throttle:-1});
  assert.equal(s.autoGear,-1);
  assert.ok(s.speed<0&&s.rpm>1500&&s.engineLoad>.9);
  action(s,'ignition');
  tick(s,1/60);
  assert.deepEqual([s.rpm,s.autoGear,s.engineLoad,s.shiftPulse],[0,0,0,0]);
});

test('quick departure preserves the recorded crank, then hands off once to live revs',async()=>{
  const targets=[],cancels=[];
  function node(){
    const param={setValueAtTime(){},linearRampToValueAtTime(){},
      cancelScheduledValues(time){cancels.push(time);},
      setTargetAtTime(value,time,tau){targets.push({value,time,tau});}};
    return {gain:param,frequency:param,Q:{},playbackRate:param,connect(){},disconnect(){},start(){},stop(){}};
  }
  const ctx={currentTime:0,createBiquadFilter:node,createGain:node,createBufferSource:node};
  const audio=createEngineAudio(ctx,node(),{loadBuffer:async()=>({duration:2.46})});
  await audio.ready;
  function update(time,load){
    ctx.currentTime=time;
    audio.update({running:true,rpm:load?2500:780,load});
  }
  update(0,0);update(.6,.8);update(1.1,0);
  assert.deepEqual(cancels,[0],'cranking and parked idle leave the original envelope intact');
  update(1.2,.8);update(1.4,.8);
  assert.deepEqual(cancels,[0,1.2]);
  assert.deepEqual(targets.filter(t=>t.time===1.2&&t.tau===.075).map(t=>t.value),[1,0]);
  assert.equal(audio.diagnostics().starts,1);
  audio.dispose();
});
