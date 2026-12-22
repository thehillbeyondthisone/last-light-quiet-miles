import test from 'node:test';
import assert from 'node:assert/strict';
import {createMushroomJourney,createMushroomRhythm} from '../src/z31/mushroomJourney.js';
import {Group} from 'three/webgpu';
import {createCabinBreathing} from '../src/z31/cabinBreathing.js';
import {createVibeSettings} from '../src/z31/vibeSettings.js';
import {createCabinStorage,CABIN_ITEMS} from '../src/z31/cabinStorage.js';
import {createCabinDisplays} from '../src/z31/cabinDisplays.js';

test('organic timing varies pace and leaves short rests without exceeding the chosen strength',()=>{
  const {rhythm,update}=createMushroomRhythm();
  for(let i=0;i<100;i++)update(.1,1,0);
  assert.equal(rhythm.rate,1);assert.equal(rhythm.amount,1);
  assert.ok(Math.abs(rhythm.clock-10)<1e-9);
  const rates=[],rests=[];
  for(let i=0;i<1200;i++){
    const previous=rhythm.clock;
    update(.1,.8,100);
    assert.ok(rhythm.clock>previous&&rhythm.clock-previous<.16);
    assert.ok(rhythm.amount>=0&&rhythm.amount<=.8);
    rates.push(rhythm.rate);
    if(rhythm.clarity>.9&&rhythm.amount<.4)rests.push(i);
  }
  assert.ok(Math.min(...rates)<.5&&Math.max(...rates)>1.4);
  assert.ok(rests.length>10&&rests.length<250);
  const before={...rhythm};
  update(0,.8,0);
  assert.deepEqual(rhythm,before,'paused frames hold the same clock');
  for(let i=0;i<50;i++)update(.1,.8,0);
  assert.equal(rhythm.rate,1);assert.equal(rhythm.amount,.8);
  update(.1,0,100);
  assert.equal(rhythm.amount,0);assert.equal(rhythm.clarity,0);
});

test('smooth rhythm reaches the same phases at 30 and 90 fps',()=>{
  const simulate=fps=>{
    const {rhythm,update}=createMushroomRhythm();
    for(let i=0;i<fps*90;i++)update(1/fps,1,75);
    return rhythm;
  };
  const a=simulate(30),b=simulate(90);
  assert.ok(Math.abs(a.clock-b.clock)<.02);
  assert.ok(Math.abs(a.amount-b.amount)<1e-8);
});

test('warp and colour follow the same bloom independently of DMT',()=>{
  const settings=createVibeSettings({persist:false});
  const displays=createCabinDisplays();
  const cabin=createCabinBreathing({cockpit:{car:new Group(),displays},profile:{}});
  const advance=dt=>{
    cabin.update(dt,settings.values.mushroomWarp,settings.values.mushroomColor);
    return [displays.warp.value,cabin.uniforms.color.value];
  };
  cabin.use('flyAgaric');
  assert.deepEqual(advance(9),[.5,.5]);
  settings.set('mushroomWarp',0);
  assert.deepEqual(advance(8),[0,1]);
  settings.set('mushroomColor',0);
  assert.deepEqual(advance(0),[0,0]);
  assert.equal(cabin.diagnostics().phase,'breathing');
  assert.equal(settings.values.dmtIntensity,.75);
  settings.set('dmtIntensity',1.5);
  settings.set('mushroomWarp',1.75);
  assert.deepEqual(advance(0),[1.75,0]);
  settings.set('mushroomColor',.35);
  assert.deepEqual(advance(0),[1.75,.35]);
  settings.reset();
  assert.deepEqual(advance(0),[1,1]);
  cabin.stop();
  assert.deepEqual(advance(20),[0,0]);
});
test('old mushroom intensity becomes the initial value for both independent sliders',()=>{
  let saved=JSON.stringify({mushroomIntensity:1.45});
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>saved,setItem:(_,json)=>{saved=json;}
  }});
  try{
    const settings=createVibeSettings();
    assert.equal(settings.values.mushroomWarp,1.45);
    assert.equal(settings.values.mushroomColor,1.45);
    settings.set('mushroomColor',0);
    const {values}=createVibeSettings();
    assert.equal(values.mushroomColor,0);
    assert.equal(values.mushroomWarp,1.45);
  }finally{
    if(original)Object.defineProperty(globalThis,'localStorage',original);
    else delete globalThis.localStorage;
  }
});

test('mushrooms wait, bloom gradually, and settle fully without reloading',()=>{
  const journey=createMushroomJourney();assert.equal(journey.update(100),0);
  assert.equal(journey.start('glowingMushroom'),true);assert.equal(journey.update(1),0);
  const early=journey.update(2),middle=journey.update(6);
  assert.ok(early>0&&early<.1);assert.equal(middle,.5);assert.equal(journey.update(8),1);
  assert.equal(journey.start('glowingMushroom'),false);assert.equal(journey.snapshot().phase,'settling');
  assert.equal(journey.update(10),.5);assert.equal(journey.update(10),0);assert.equal(journey.snapshot().source,null);
  assert.equal(journey.update(100),0);
});
test('changing mushrooms cannot double intensity or snap an active bloom off',()=>{
  const journey=createMushroomJourney();journey.start('glowingMushroom');journey.update(9);
  const before=journey.snapshot().amount;journey.start('flyAgaric');assert.equal(journey.update(1),before);
  assert.equal(journey.snapshot().source,'flyAgaric');assert.equal(journey.update(100),1);
  journey.stop();journey.update(2);journey.start('flyAgaric');assert.ok(journey.update(1)>=.9);
});
test('old saves gain both mushrooms with enough room to return every item',()=>{
  const kit=createCabinStorage({storage:{getItem:()=>JSON.stringify({version:1,homes:{map:'door-pocket'}})}});
  assert.equal(kit.where('map'),'door-pocket');
  for(const id of ['glowingMushroom','flyAgaric']){
    assert.ok(CABIN_ITEMS.includes(id));assert.equal(kit.where(id),'glovebox');
    kit.hold(id);assert.equal(kit.returnHome(id),'glovebox');assert.equal(kit.canStore(id,'armrest').reason,'fit');
  }
  for(const id of CABIN_ITEMS)assert.equal(kit.store(id,'glovebox').ok,true);
});
