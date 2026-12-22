import assert from 'node:assert/strict';
import test from 'node:test';
import {createNightScore} from '../src/z31/nightScore.js';
import {createCabinMechanics,createMirrorPendulum} from '../src/z31/cabinMechanics.js';
import {createFerryBroadcast} from '../src/z31/ferryRadio.js';
import {createState,action,reception} from '../src/z31/state.js';
import {createSongDirector,NSANE_DRIVE} from '../src/z31/songDrive.js';
import {createDriveWeather} from '../src/z31/driveWeather.js';
import {createNightMemories} from '../src/z31/nightMemories.js';
import {createVibeDrive} from '../src/z31/vibeDrive.js';

test('the mirror card catches the attack and settles, including after a dropped frame',()=>{
  const simulate=hz=>{
    const card=createMirrorPendulum(),state={speakerBass:.7};
    for(let i=0;i<hz/6;i++)card.update(state,1/hz,0,0);
    const initial=card.pose.x;assert.ok(initial>.05&&initial<.08);
    for(let i=0;i<60;i++)card.update(state,.25,0,0);
    assert.ok(Math.abs(card.pose.x)<.0001);
    card.update({speakerBass:1,muted:true},.1,0,0);
    assert.ok(Math.abs(card.pose.x)<.0001);
    return initial;
  };
  assert.ok(Math.abs(simulate(30)-simulate(120))<.0001);
});

test('Last Ferry is an original stereo program. The signal opens over water and recedes in the tunnel',()=>{
  const s=createState();action(s,'ferryRadio');
  assert.equal(reception(s).station.name,'LAST FERRY');assert.equal(s.preset,5);
  assert.equal(s.ignition,false);assert.equal(s.tape,false);
  s.nightMix={bay:1};const overWater=reception(s).strength;
  s.nightMix={tunnel:1};assert.ok(reception(s).strength<overWater*.5);
  const buffers=createFerryBroadcast({createBuffer:(channels,size,rate)=>{
    assert.equal(channels,2);
    const data=[new Float32Array(size),new Float32Array(size)];
    return {duration:size/rate,getChannelData:c=>data[c]};
  }});
  assert.deepEqual(buffers.map(b=>b.duration),[48,36]);
  for(const b of buffers){
    const l=b.getChannelData(0),r=b.getChannelData(1);
    let loudest=0,width=0;
    for(let i=0;i<l.length;i++){
      loudest=Math.max(loudest,Math.abs(l[i]),Math.abs(r[i]));
      width+=Math.abs(l[i]-r[i]);
    }
    assert.ok(loudest>.03&&loudest<.5&&width>100);
    assert.ok(Math.abs(l[0]-l.at(-1))<.01);
  }
});

function advance(score,seconds,{hz=60,state={},levels={}}={}){
  for(let i=0;i<seconds*hz;i++)score.update(1/hz,state,levels);
  return {...score.mix};
}
test('four independent experiences can overlap, hold through pause, and clear without losing the road or music',()=>{
  const score=createNightScore(),state={roadCovered:true,gear:'P',tape:true},levels={gate:1,energy:.8,bass:.7};
  score.toggle('cannabis');score.toggle('lsd');
  advance(score,28,{state,levels});
  score.update(.05,state,levels,.72,.63);
  const before=score.diagnostics();
  assert.equal(before.dmt,.63);assert.equal(before.mushrooms,.72);
  assert.ok(before.lsd>.45&&before.cannabis>.77&&before.afterglow>.5);
  score.update(0,{});assert.deepEqual(score.diagnostics(),before);
  score.clear();
  for(const id of ['lsd','cannabis','dmt','mushrooms','afterglow'])assert.equal(score.mix[id],0);
  assert.ok(score.mix.tunnel>.98&&score.mix.phrase>.45);
  assert.deepEqual(state,{roadCovered:true,gear:'P',tape:true});
});
test('the long sides have finite tails and agree across different refresh rates',()=>{
  const simulate=hz=>{
    const score=createNightScore();score.toggle('lsd');score.toggle('cannabis');
    const peak=advance(score,21,{hz});
    advance(score,164,{hz});assert.ok(score.mix.cannabis<.02&&score.mix.lsd>.35);
    const end=advance(score,130,{hz});
    assert.ok(end.lsd<.01&&end.afterglow>0);
    return peak;
  };
  const a=simulate(30),b=simulate(90);
  assert.ok(Math.abs(a.lsd-b.lsd)<.003&&Math.abs(a.cannabis-b.cannabis)<.003);
});
test('opening light follows actual tunnel exit even with no song and a different pace',()=>{
  const score=createNightScore();
  advance(score,4,{state:{roadCovered:true}});
  const exit=advance(score,3);assert.ok(exit.exit>.98&&exit.tunnel<.03);
  assert.equal(advance(score,10).exit,0);
  const levels={energy:.9,gate:1,bass:.85};
  assert.ok(score.update(.05,{},levels).phrase<.01);
  assert.ok(advance(score,10,{levels}).phrase>.6);
});
test('an ended side leaves the engine and rain, while play resumes from the intro and a replacement releases direction',()=>{
  const director=createSongDirector(),frame={title:NSANE_DRIVE.title,cassetteId:'nsane-redux',status:'ready',playing:true,time:237,energy:.2};
  const prior={...director.update(.01,frame)};
  for(let i=0;i<300;i++)director.update(.05,{...frame,playing:false,time:0,ended:true});
  const end=director.diagnostics();
  assert.equal(end.phase,'runout');assert.equal(end.mediaTime,NSANE_DRIVE.duration);assert.ok(end.rain>prior.rain+.2);
  assert.equal(director.update(.05,{...frame,time:.1}).phase,'intro');
  assert.equal(director.update(.05,{...frame,cassetteId:'local-copied'}),null);
});
test('a reloaded original in the wallet can engage the authored pace even after other tapes have played',()=>{
  const driver=createVibeDrive(),songDrive={profile:'nsane-redux',active:true,targetSpeed:94};
  const state={ignition:true,cruise:true,source:'tape',gear:'D',parked:false,targetSpeed:75,songDrive};
  driver.setTempoCruise(true,state);
  const result=driver.update(state,.05,{},{title:'NSANE (REDUX)',trackId:6,cassetteId:'nsane-redux',playing:true});
  assert.equal(result.desiredSpeed,94);
});
test('hot engine ticks space out and stop on restart, and a closed latch responds to a bass attack once',()=>{
  const unit=createCabinMechanics();
  assert.equal(unit.update({ignition:false,coolant:1},.1).ting,0);
  unit.update({ignition:true,coolant:1},.1);
  unit.update({ignition:false},0);
  const ticks=[];
  for(let i=0;i<80;i++){
    const sound=unit.update({ignition:false,speakerBass:.5},.1);
    if(sound.ting)ticks.push(sound.ting);
    if(!i)assert.ok(sound.rattle>0);else assert.equal(sound.rattle,0);
  }
  assert.ok(ticks.length>=3&&ticks.at(-1)<ticks[0]);
  for(let i=0;i<30;i++)assert.equal(unit.update({ignition:true,coolant:1},.1).ting,0);
  assert.equal(unit.update({speakerBass:.55,glovebox:true},.1).rattle,0);
  assert.equal(unit.update({speakerBass:1,muted:true},.1).rattle,0);
});
test('a parked slip preserves the tape position across reload and rain recall respects the climate switch',()=>{
  let saved=null;
  const storage={getItem:()=>saved,setItem:(_,v)=>saved=v};
  const memory=createNightMemories({storage}),state={x:0,z:0,gear:'P',parked:true,volume:.5,rain:true};
  for(let i=1;i<=60;i++)memory.update(state,.1,{scene:'journey',audio:{title:'Night',source:'tape',cassetteId:'night-demo',audible:true,playing:true,position:6+i*.1}});
  const [slip]=createNightMemories({storage}).snapshot().receipts;
  assert.ok(Math.abs(slip.cue-6)<.001);
  const weather=createDriveWeather();state.rememberedRain={value:0,seconds:30};
  for(let i=0;i<40;i++)weather.update(state,.1,i*.1);
  assert.ok(state.weatherIntensity<.01);
  state.rain=false;weather.update(state,.1,5);
  assert.equal(state.rememberedRain,null);assert.equal(state.weatherIntensity,0);
});
