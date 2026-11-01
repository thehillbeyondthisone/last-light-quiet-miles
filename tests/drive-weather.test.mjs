import test from 'node:test';
import assert from 'node:assert/strict';
import {createDriveWeather,createBodyDynamics} from '../src/z31/driveWeather.js';
import {createSongTreatment} from '../src/z31/songTreatment.js';
import {createVibeSettings} from '../src/z31/vibeSettings.js';
import {createWindshieldModel} from '../src/z31/windshieldModel.js';
import {createWindshieldDrops} from '../src/z31/windshieldDrops.js';
import {driveSoundMix} from '../src/z31/driveSoundscape.js';

test('shelter softens exposure and drains local wetness while the outside storm persists',()=>{
  const weather=createDriveWeather(),s={rain:true};
  for(let i=0;i<120;i++)weather.update(s,1/60,i/60);
  const outside={...s};s.roadCovered=true;
  for(let i=0;i<600;i++)weather.update(s,1/60,2+i/60);
  assert.ok(s.weatherIntensity>.5);assert.ok(s.weatherExposure<.04);
  assert.ok(s.roadWetness<outside.roadWetness*.6);
  s.roadCovered=false;weather.update(s,1/60,12);
  assert.ok(s.weatherExposure>.035&&s.weatherExposure<.2,'shelter transition is eased');
});

test('rain off stops new storm input without instantly drying the road',()=>{
  const weather=createDriveWeather(),s={rain:true};weather.update(s,1/60,0);
  const wet=s.roadWetness;s.rain=false;weather.update(s,1/60,1);
  assert.equal(s.weatherIntensity,0);assert.equal(s.weatherWindX,0);assert.ok(s.roadWetness>wet*.99);
});

test('rain amount persists across reloads, accepts zero and clamps to the available range',t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),saved=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)}});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;});
  const settings=createVibeSettings();assert.equal(settings.values.rainAmount,100);
  settings.set('rainAmount',25);assert.equal(createVibeSettings().values.rainAmount,25);
  settings.set('rainAmount',0);assert.equal(createVibeSettings().values.rainAmount,0);
  settings.set('rainAmount',180);assert.equal(settings.values.rainAmount,100);
  settings.set('rainAmount',-20);assert.equal(settings.values.rainAmount,0);
  settings.set('rainAmount',NaN);assert.equal(settings.values.rainAmount,100);
});

test('manual rain amount scales ordinary and song-directed weather, and zero stops input immediately',()=>{
  for(const songDrive of [null,{active:true,rain:1}]){
    const heavy={rain:true,rainAmount:1,songDrive},light={rain:true,rainAmount:.25,songDrive};
    const heavyWeather=createDriveWeather(),lightWeather=createDriveWeather();
    for(let i=0;i<240;i++){heavyWeather.update(heavy,1/60,i/60);lightWeather.update(light,1/60,i/60);}
    assert.ok(heavy.weatherIntensity>.5);
    assert.ok(Math.abs(light.weatherIntensity-heavy.weatherIntensity*.25)<1e-10);
    assert.ok(light.roadWetness<heavy.roadWetness,'drizzle adds less new water to the road');
    const wet=heavy.roadWetness;heavy.rainAmount=0;heavyWeather.update(heavy,1/60,4);
    assert.equal(heavy.weatherIntensity,0);assert.equal(heavy.weatherWindX,0);assert.equal(heavy.weatherWindZ,0);
    assert.ok(heavy.roadWetness>wet*.99,'amount zero does not erase existing wet pavement');
    heavy.rainAmount=.4;heavyWeather.update(heavy,1/60,4);assert.ok(heavy.weatherIntensity>0&&heavy.weatherIntensity<=.4);
    heavy.rain=false;heavyWeather.update(heavy,1/60,4);assert.equal(heavy.weatherIntensity,0);
    assert.equal(heavy.rainAmount,.4,'the on/off switch preserves the selected amount');
  }
});

test('zero, drizzle and heavy rain reach glass deposition and sound, including partial scenes',()=>{
  const amounts=[0,.25,1],wetness=[];
  for(const rainAmount of amounts){
    const state={rain:true,rainAmount},model=createWindshieldModel();
    for(let i=0;i<600;i++)model.update(state,1/60);
    wetness.push(model.diagnostics().meanWetness);
    assert.equal(model.diagnostics().rainExposure,rainAmount);
    const water=createWindshieldDrops({count:1,random:()=>.5});water.drops[0].r=0;
    water.update(state,.1,{wetnessAt:()=>.6});
    assert.equal(water.diagnostics().respawns,rainAmount===0?0:1);
    const mix=driveSoundMix(state);assert.equal(mix.rain,rainAmount);
    assert.equal(mix.glassRain,rainAmount*.034);
  }
  assert.equal(wetness[0],0);assert.ok(wetness[1]<wetness[2]);
  assert.equal(driveSoundMix({rain:true,rainAmount:0,weatherIntensity:1}).glassRain,0,'zero also overrides a stale weather frame');
});

test('song weather takes several seconds to change and retains manual rain and shelter controls',()=>{
  const weather=createDriveWeather(),s={rain:true,songDrive:{active:true,rain:.2}};
  weather.update(s,.1,0);assert.ok(s.weatherIntensity>.7,'light-rain cue does not cut a storm instantly');
  for(let i=0;i<1200;i++)weather.update(s,1/60,i/60);
  assert.ok(s.weatherIntensity>.19&&s.weatherIntensity<.23);
  const quiet=s.weatherIntensity;s.songDrive.rain=.6;weather.update(s,.1,20);
  assert.ok(s.weatherIntensity>quiet&&s.weatherIntensity<quiet+.02,'new phrase ramps weather slowly');
  s.roadCovered=true;
  for(let i=0;i<300;i++)weather.update(s,1/60,20+i/60);
  assert.ok(s.weatherExposure<.04,'the tunnel still shelters the car');
  s.rain=false;weather.update(s,1/60,25);
  assert.equal(s.weatherIntensity,0);assert.equal(s.weatherWindX,0);
  s.rain=true;s.roadCovered=false;s.songDrive=null;
  for(let i=0;i<300;i++)weather.update(s,1/60,25+i/60);
  assert.ok(s.weatherIntensity>.6,'ordinary weather returns when the song treatment stops');
});

test('invalid song weather falls back to ordinary finite weather',()=>{
  const weather=createDriveWeather(),s={rain:true,songDrive:{active:true,rain:NaN}};
  for(let i=0;i<60;i++)weather.update(s,1/60,i/60);
  assert.ok(s.weatherIntensity>.5);assert.ok(Object.values(weather.diagnostics()).every(Number.isFinite));
});

test('song lighting does not accumulate, restores cleanly, and leaves physical light switches alone',()=>{
  const ambient={isLight:true,isHemisphereLight:true,intensity:.23};
  const moon={isLight:true,isDirectionalLight:true,intensity:1.08};
  const headlight={isLight:true,name:'Headlight',intensity:38};
  const sign={isLight:true,name:'East Port / nearby sign wash',intensity:0};
  const scene={environmentIntensity:.13,traverse:fn=>[ambient,moon,headlight,sign].forEach(fn)};
  const renderer={toneMappingExposure:1.25};
  const rain={params:{opacity:.56},setOpacity(value){this.params.opacity=value;}};
  const ground={uniforms:{reflectionStrength:{value:.34},normalWarp:{value:.006},rippleStrength:{value:.016}}};
  const treatment=createSongTreatment({scene,road:{isJourney:true},atmosphere:{rain,ground},renderer});
  const s={songDrive:{active:true,profile:'nsane-redux',drive:.5,energy:.5,phase:'driving'}};
  for(let i=0;i<500;i++){
    treatment.beforeFrame();
    // Simulates the real owner easing its previous value toward an ambient level.
    ambient.intensity+=(.23-ambient.intensity)*.1;
    treatment.update(s,1/60);
  }
  assert.ok(Math.abs(ambient.intensity-.23*.58)<1e-10);
  assert.ok(Math.abs(moon.intensity-1.08*.32)<1e-10);
  assert.equal(headlight.intensity,38);assert.equal(sign.intensity,0,'low-quality light pool stays off');
  assert.ok(rain.params.opacity<.56);
  assert.ok(ground.uniforms.reflectionStrength.value<.34);
  renderer.toneMappingExposure=2;
  treatment.beforeFrame();treatment.update({songDrive:null},1/60);
  assert.equal(renderer.toneMappingExposure,2,'an outside setting change is preserved');
  assert.equal(ambient.intensity,.23);assert.equal(moon.intensity,1.08);
  assert.equal(scene.environmentIntensity,.13);assert.equal(rain.params.opacity,.56);
  assert.equal(ground.uniforms.reflectionStrength.value,.34);
  assert.equal(treatment.diagnostics().active,false);
  assert.equal(treatment.diagnostics().passes,0);
});

test('suspension reacts to braking and cornering without changing any tracked pose',()=>{
  const body=createBodyDynamics(),s={speed:55,steer:.6,travel:20,headPosition:[1,2,3]};
  const pose=[...s.headPosition];for(let i=0;i<90;i++)body.update(s,1/60,i/60);
  const cruising=body.diagnostics();assert.ok(cruising.roll<0);s.speed=0;
  const braking=body.update(s,1/60,2);assert.ok(braking.pitch<cruising.pitch);
  assert.deepEqual(s.headPosition,pose);assert.equal(body.diagnostics().trackedCameraMotion,false);
  const partial=body.update({speed:Infinity,travel:NaN,steer:Infinity},NaN,NaN);
  assert.ok(Object.values(partial).every(Number.isFinite));
  const weather=createDriveWeather(),state={rain:true};weather.update(state,NaN,NaN);
  assert.ok(Object.values(weather.diagnostics()).every(Number.isFinite));
});
