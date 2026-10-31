import test from 'node:test';
import assert from 'node:assert/strict';
import {createWindshieldModel,WINDSHIELD,WIPER_WATER_BINS} from '../src/z31/windshieldModel.js';
import {createWiperWater} from '../src/z31/wiperWater.js';

function sweep({blade=0,fromAngle=1,toAngle=.9,bin=5,volume=0}={}){
  const waterByRadius=new Float32Array(WIPER_WATER_BINS);waterByRadius[bin]=volume;
  return{blade,pivotX:WINDSHIELD.pivots[blade],fromAngle,toAngle,direction:Math.sign(toAngle-fromAngle),dt:.07,waterByRadius};
}
const sum=array=>array.reduce((a,b)=>a+b,0);

test('dry wiper motion does not create water, trails or beads',()=>{
  const model=createWindshieldModel(),transport=createWiperWater();let motion=0,stamps=0,beads=0;
  const callbacks={depositSegment(){stamps++;},depositSmear(){stamps++;},emitBead(){beads++;}};
  for(let i=0;i<180;i++){
    model.update({rain:false,wipers:2},1/60);
    const events=model.consumeWiperSweeps();motion+=events.length;
    assert.ok(events.every(event=>sum(event.waterByRadius)===0));
    transport.update(1/60,events,callbacks);
  }
  assert.ok(motion>20,'signed blade motion is tracked even when dry');
  assert.equal(stamps,0);assert.equal(beads,0);assert.equal(transport.diagnostics().collected,0);
  assert.equal(model.diagnostics().meanWetness,0);assert.equal(model.diagnostics().meanTrail,0);
});

test('wet model reports actual signed pickup per radial bin and a bounded consumable queue',()=>{
  const model=createWindshieldModel();let total=0,reversals=0,lastDirection=0;
  for(let i=0;i<360;i++){
    model.update({rain:true,weatherIntensity:1,wipers:2},1/60);
    for(const event of model.consumeWiperSweeps()){
      assert.equal(event.waterByRadius.length,WIPER_WATER_BINS);
      assert.equal(event.direction,Math.sign(event.toAngle-event.fromAngle));
      assert.ok(event.dt>0&&event.waterByRadius.every(v=>Number.isFinite(v)&&v>=0));
      total+=sum(event.waterByRadius);
      if(event.blade===0){if(lastDirection&&event.direction!==lastDirection)reversals++;lastDirection=event.direction;}
    }
  }
  assert.ok(total>1e-8&&total<1e-5,'pickup is a bounded water volume in cubic metres');
  assert.ok(reversals>=4,'outgoing and returning sub-sweeps preserve their sign');
  assert.equal(model.consumeWiperSweeps().length,0,'events are consumed exactly once');
  for(let i=0;i<600;i++)model.update({rain:true,wipers:2},1/60);
  assert.ok(model.consumeWiperSweeps().length<=64,'an unused queue cannot grow indefinitely');
});

test('retained water travels toward the blade tip while conserving reservoir volume',()=>{
  const transport=createWiperWater();
  transport.update(0,[sweep({bin:2,volume:4e-8})]);
  const start=transport.diagnostics();
  for(let i=0;i<120;i++)transport.update(1/60,[]);
  const after=transport.diagnostics();
  assert.ok(after.meanRadius>start.meanRadius+.01,'water moves outward between sparse pickup events');
  assert.ok(Math.abs(after.reservoir-start.reservoir)<1e-18);
  assert.ok(Math.abs(after.massError)<1e-18);
});

test('a reversal sheds water at the turn and a rejected bead retains its volume',()=>{
  const transport=createWiperWater(),beads=[];
  transport.update(0,[sweep({bin:14,volume:1e-7})]);
  transport.update(.02,[sweep({fromAngle:.9,toAngle:1,bin:14})],{
    emitBead(...bead){beads.push(bead);return true;},
  });
  const emitted=transport.diagnostics();
  assert.equal(emitted.reversals,1);assert.ok(beads.length>0&&emitted.beadVolume>0);
  assert.ok(beads.every(values=>values.every(Number.isFinite)));
  assert.ok(Math.abs(emitted.collected-emitted.reservoir-emitted.released)<1e-18);
  const rejected=createWiperWater();rejected.update(0,[sweep({bin:14,volume:1e-7})]);
  const before=rejected.diagnostics().reservoir;
  rejected.update(.02,[sweep({fromAngle:.9,toAngle:1,bin:14})],{emitBead:()=>false});
  assert.equal(rejected.diagnostics().beads,0);
  assert.ok(Math.abs(rejected.diagnostics().reservoir-before)<1e-18);
});

test('leading ridges follow stroke direction and residual smears vary along the blade',()=>{
  const transport=createWiperWater(),ridges=[],smears=[];
  const event=sweep({bin:0,volume:3e-8});event.waterByRadius.fill(3e-8);
  transport.update(.03,[event],{
    depositSegment(...args){ridges.push(args);return true;},
    depositSmear(...args){smears.push(args);return true;},
  });
  assert.ok(ridges.length>8&&smears.length>2);
  const leadingAngle=event.toAngle+event.direction*.018;
  const [, ,endX,endY]=ridges[0];
  assert.ok(Math.abs(Math.atan2(-(endX-event.pivotX),endY-WINDSHIELD.pivotY)-leadingAngle)<1e-9);
  assert.ok(new Set(smears.map(args=>args[5].toFixed(3))).size>2,'smears are uneven rather than equal opaque spokes');
  assert.ok(smears.every(([x0,y0,x1,y1])=>Math.hypot(x1-x0,y1-y0)<=.0351),'stamps fit the trail field teleport guard');
  const diagnostics=transport.diagnostics();
  assert.ok(diagnostics.smearVolume>0&&diagnostics.massError<1e-18);
});

test('water leaving an out-of-pane blade tip drains without spawning an off-glass bead',()=>{
  const transport=createWiperWater();let beads=0;
  transport.update(0,[sweep({fromAngle:1.5,toAngle:1.48,bin:15,volume:1e-7})]);
  const before=transport.diagnostics().reservoir;
  transport.update(.1,[],{emitBead(){beads++;return true;}});
  const after=transport.diagnostics();
  assert.ok(after.drained>0&&after.reservoir<before);
  assert.equal(beads,0);assert.equal(after.beadVolume,0);
  assert.ok(Math.abs(after.massError)<1e-18);
});

test('reservoir and callback budgets remain finite under extreme or incomplete inputs',()=>{
  const transport=createWiperWater({maxSegments:4,maxBeads:2}),events=[];
  for(let i=0;i<32;i++){
    const event=sweep({fromAngle:i%2?.7:1,toAngle:i%2?1:.7});event.waterByRadius.fill(1000);events.push(event);
  }
  transport.update(Infinity,events,{depositSegment:()=>true,depositSmear:()=>true,emitBead:()=>true});
  transport.update(NaN,[null,{blade:9},{blade:0,fromAngle:NaN,toAngle:Infinity}],{});
  const result=transport.diagnostics();
  assert.ok(result.reservoir<=.000002*2&&result.frameSegments<=4&&result.frameBeads<=2);
  assert.ok(Object.values(result).filter(value=>typeof value==='number').every(Number.isFinite));
  assert.ok(Math.abs(result.massError)<1e-15);
});
