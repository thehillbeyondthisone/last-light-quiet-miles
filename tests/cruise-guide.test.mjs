import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createCruiseGuide} from '../src/z31/cruiseGuide.js';
import {createState,tick,MAX_YAW_RATE} from '../src/z31/state.js';

function mapWithFootprint(map) {
  const cellOf=(x,z)=>{const i=Math.floor((x-map.center.x+map.size/2)/map.cell),j=Math.floor((z-map.center.z+map.size/2)/map.cell);return i<0||j<0||i>=map.resolution||j>=map.resolution?-1:j*map.resolution+i;};
  map.footprintFree=(x,z,heading)=>{
    const s=Math.sin(heading),c=Math.cos(heading);
    return [[-.85,-2.6],[.85,-2.6],[0,-2.6],[-.85,1.9],[.85,1.9],[-.85,0],[.85,0],[-.85,-1.3],[.85,-1.3]].every(([a,b])=>map.grid[cellOf(x+a*c+b*s,z-a*s+b*c)]===4);
  };
  return map;
}
function street({curve=true,pillar=true}={}) {
  const n=256,cell=.5,size=n*cell,center={x:0,z:-30},grid=new Uint8Array(n*n).fill(5);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=center.x-size/2+(i+.5)*cell,z=center.z-size/2+(j+.5)*cell,middle=curve?4*Math.sin(-z/20):0;
    if(z>-88&&z<18&&Math.abs(x-middle)<5.5&&!(pillar&&z<-26&&z>-30&&Math.abs(x-middle)<.7))grid[j*n+i]=4;
  }
  return mapWithFootprint({resolution:n,cell,size,center,grid});
}
function driving() {
  return Object.assign(createState(),{ignition:true,parked:false,gear:'D',cruise:true});
}
function step(guide,state,map,dt=1/60,input={}) {
  const control=guide.update(state,dt,input);
  tick(state,dt,control?{...input,steer:control.steer,cruiseSpeedLimit:control.speedLimit}:input,map);
  return control;
}

test('neutral cruise steers around a prop and bends, then stops before the finite route ends',()=>{
  const map=street(),guide=createCruiseGuide({map}),state=driving();let previousHeading=state.heading,turned=false;
  for(let i=0;i<90*60;i++){
    step(guide,state,map);assert.equal(state.bumped,false,'the real collision gate must never be touched');
    assert.ok(Math.abs(state.heading-previousHeading)<=MAX_YAW_RATE/60+1e-9);previousHeading=state.heading;
    turned||=Math.abs(state.heading)>.1;
    if(i>600&&state.speed===0&&guide.diagnostics().status==='route-end')break;
  }
  assert.ok(state.z<-75,`cruise should pass the obstacle and both bends, reached ${state.z}`);
  assert.ok(turned);assert.equal(state.contacts||0,0);assert.equal(state.speed,0);
  assert.equal(guide.diagnostics().status,'route-end',JSON.stringify({x:state.x,z:state.z,...guide.diagnostics()}));assert.equal(state.targetSpeed,55);
});

test('cruise settles onto an open straight without hunting left and right',()=>{
  const map=street({curve:false,pillar:false}),guide=createCruiseGuide({map}),state=Object.assign(driving(),{x:1,heading:.08});
  let sign=0,reversals=0,peakSlew=0,previousSteer=state.steer;
  for(let i=0;i<8*60;i++){
    step(guide,state,map);assert.equal(state.bumped,false);
    peakSlew=Math.max(peakSlew,Math.abs(state.steer-previousSteer)*60);previousSteer=state.steer;
    if(i>3*60&&Math.abs(state.steer)>.025){const next=Math.sign(state.steer);if(sign&&next!==sign)reversals++;sign=next;}
  }
  assert.ok(Math.abs(state.x)<.4,`settled lateral error: ${state.x}`);
  assert.ok(Math.abs(state.heading)<.015,`settled heading error: ${state.heading}`);
  assert.ok(reversals<=1,`no repeated countersteering on an open straight: ${reversals}`);
  assert.ok(peakSlew<=1.3+1e-9,`wheel slew remains bounded: ${peakSlew}`);
});

for(const mode of ['turn','loop'])test(`endless ${mode}: cruise keeps speed to the end, cuts to the next leg and keeps driving`,()=>{
  const map=street(),guide=createCruiseGuide({map,endless:()=>true}),state=driving();let cuts=0,minSpeedAfterStart=Infinity;
  for(let i=0;i<120*60&&cuts<3;i++){
    step(guide,state,map);assert.equal(state.bumped,false,`no contact (${mode}) at ${state.x.toFixed(1)},${state.z.toFixed(1)}`);
    if(i>8*60)minSpeedAfterStart=Math.min(minSpeedAfterStart,state.speed);
    if(guide.diagnostics().cutPending){const before=state.heading;assert.ok(guide.cut(state,mode));cuts++;
      if(mode==='turn')assert.ok(Math.abs(Math.cos(state.heading-before))>.7&&Math.cos(state.heading-before)<0,'turned around');}
  }
  assert.equal(cuts,3,`three cuts in two minutes (${mode})`);assert.equal(state.contacts||0,0);
  assert.ok(minSpeedAfterStart>12,`never stops at the alley ends (${minSpeedAfterStart.toFixed(1)} km/h)`);
  assert.equal(guide.diagnostics().leg,mode==='turn'?'backward':'forward');
});

for(const input of [{throttle:.01},{steer:-.01},{directSteer:true}])test(`manual ${Object.keys(input)[0]} releases assistance until cruise is switched off and on`,()=>{
  const map=street({pillar:false}),guide=createCruiseGuide({map}),state=driving();
  assert.ok(guide.update(state,1/60,{}));assert.equal(guide.update(state,1/60,input),null);
  for(let i=0;i<60;i++)assert.equal(guide.update(state,1/60,{}),null);
  state.cruise=false;assert.equal(guide.update(state,1/60,{}),null);
  state.cruise=true;assert.ok(guide.update(state,1/60,{}));
});

test('park, ignition, selector and reverse interlocks prevent route assistance',()=>{
  for(const overrides of [{parked:true},{ignition:false},{gear:'N'},{gear:'R'},{speed:-1},{cruise:false}]){
    const map=street(),guide=createCruiseGuide({map}),state=Object.assign(driving(),overrides);
    assert.equal(guide.update(state,1/60,{}),null);
  }
  assert.equal(createCruiseGuide().update(driving(),1/60,{}),null);
});

test('an obstruction discovered after route planning is braked for without bypassing collision',()=>{
  const map=street({curve:false,pillar:false}),guide=createCruiseGuide({map}),state=driving(),free=map.footprintFree;
  // A lower music/manual target alone eases speed down; the guide must predict
  // that behavior rather than assuming its stronger obstruction braking.
  state.speed=42;state.targetSpeed=30;
  map.footprintFree=(x,z,h)=>z>-25&&free(x,z,h);
  for(let i=0;i<30*60;i++){step(guide,state,map);assert.equal(state.bumped,false);}
  assert.ok(state.z>-25&&state.z<-10);assert.equal(state.speed,0);assert.equal(state.contacts||0,0);
  assert.equal(state.targetSpeed,30);assert.equal(guide.diagnostics().status,'blocked');
});

// The locally captured original city map is evidence, not a required bundled
// asset. When available, test the exact geometry that caused the reported stop.
const actualMapPath=new URL('../evidence/cruise-map.json',import.meta.url);
test('original alley cruise stays smooth, clears every bend and stops without contact',{skip:!fs.existsSync(actualMapPath)},context=>{
  const map=JSON.parse(fs.readFileSync(actualMapPath,'utf8'));map.grid=gunzipSync(Buffer.from(map.grid,'base64'));mapWithFootprint(map);
  for(const dt of [1/60,1/90,.05]){
    const guide=createCruiseGuide({map}),state=driving();
    let previousSteer=0,variation=0,peakSlew=0,reversals=0,sign=0;
    for(let t=0;t<100;t+=dt){
      step(guide,state,map,dt);assert.equal(state.bumped,false,`contact at dt ${dt}, z ${state.z}`);
      if(t>2&&state.speed>10){
        const change=Math.abs(state.steer-previousSteer);variation+=change;peakSlew=Math.max(peakSlew,change/dt);
        if(Math.abs(state.steer)>.025){const next=Math.sign(state.steer);if(sign&&next!==sign)reversals++;sign=next;}
      }
      previousSteer=state.steer;
      if(t>10&&state.speed===0&&guide.diagnostics().status==='route-end')break;
    }
    context.diagnostic(JSON.stringify({dt,variation,peakSlew,reversals}));
    // Captured pre-fix guide: variation 14.91, peak slew 3.05/s, 19 reversals
    // at 60 Hz. Require the comfort improvement over the same entire real alley,
    // while retaining all collision/end-of-route assertions below.
    assert.ok(variation<7,`wheel correction travel at dt ${dt}: ${variation}`);
    assert.ok(peakSlew<=1.3+1e-9,`peak wheel correction speed at dt ${dt}: ${peakSlew}`);
    assert.ok(reversals<=11,`left/right corrections at dt ${dt}: ${reversals}`);
    assert.ok(state.z<-260,`actual route progress at dt ${dt}: ${state.z}`);assert.equal(state.contacts||0,0);
    assert.equal(state.targetSpeed,55);assert.equal(state.speed,0);assert.equal(guide.diagnostics().status,'route-end');
  }
});

test('original alley endless cruise turns around at both ends without contact',{skip:!fs.existsSync(actualMapPath)},()=>{
  const map=JSON.parse(fs.readFileSync(actualMapPath,'utf8'));map.grid=gunzipSync(Buffer.from(map.grid,'base64'));mapWithFootprint(map);
  const guide=createCruiseGuide({map,endless:()=>true}),state=driving(),dt=1/60;let cuts=0;
  for(let t=0;t<200&&cuts<3;t+=dt){step(guide,state,map,dt);assert.equal(state.bumped,false,`contact at ${state.x.toFixed(1)},${state.z.toFixed(1)} leg ${guide.diagnostics().leg}`);if(guide.diagnostics().cutPending){assert.ok(guide.cut(state,'turn'));cuts++;}}
  assert.equal(cuts,3);assert.equal(state.contacts||0,0);assert.ok(guide.diagnostics().routeMeters>300);
});
