import test from 'node:test';
import assert from 'node:assert/strict';
import {createDmtJourney} from '../src/z31/dmtJourney.js';
import {Group} from 'three/webgpu';
import {createEchoCity} from '../src/z31/echoCity.js';
import {createSkyRibbons} from '../src/z31/skyRibbons.js';

function harness(values={}){
  const settings={values:{dmtMode:true,dmtIntensity:.75,dmtEvolution:'journey',dmtJourneyDuration:90,...values}};
  return {settings,journey:createDmtJourney({settings})};
}
function advance(journey,seconds,step=1/60){
  const frames=Math.round(seconds/step);for(let i=0;i<frames;i++)journey.update(seconds/frames);
  return journey.diagnostics();
}

test('city and sky share one arc and pause without advancing the clock twice',()=>{
  const frame=new Group(),city=new Group();frame.add(city);
  const {settings}=harness(),road={frame,city};
  const echo=createEchoCity({road,settings}),sky=createSkyRibbons({road,settings,echoCity:echo});
  assert.equal(sky.visionJourney,echo.visionJourney);
  assert.equal(sky.uniforms.vision,echo.vision);
  assert.equal(sky.uniforms.visionForm,echo.visionForm);
  for(let i=0;i<30;i++){echo.update({},.1);sky.update({},.1);}
  assert.ok(Math.abs(echo.visionClock.value-3)<1e-10);
  const before=echo.visionJourney.diagnostics();
  echo.update({},.1,{},true);sky.update({},.1,{},true);
  assert.deepEqual(echo.visionJourney.diagnostics(),before);
  const graph=sky.canopy.material.colorNode;
  sky.setQuality(true);echo.setQuality(true);sky.update({},0);
  assert.equal(sky.canopy.visible,false);assert.equal(sky.canopy.material.colorNode,graph);
  assert.equal(echo.diagnostics().dmtSurfaceRelief,false);
  sky.dispose();echo.dispose();
});

test('journey unfolds through distinct channels and returns continuously to onset',()=>{
  const {journey}=harness(),onset=advance(journey,2);
  assert.equal(onset.stage,'onset');assert.ok(onset.amount>.1&&onset.amount<.65,'onset should be visible while still building toward peak');
  assert.ok(onset.fold<onset.detail&&onset.finish<.2,'onset begins with surface detail and a subdued finish');
  const unfolding=advance(journey,25);
  assert.equal(unfolding.stage,'unfolding');assert.ok(unfolding.fold>onset.fold+.25);
  const chamber=advance(journey,27);
  assert.equal(chamber.stage,'chamber');assert.ok(chamber.finish>.96&&chamber.detail>.96&&chamber.morph>.85);
  const returning=advance(journey,24);
  assert.equal(returning.stage,'return');assert.ok(returning.fold<chamber.fold&&returning.finish<chamber.finish);
  const before=advance(journey,11.9),after=advance(journey,.2);
  assert.ok(before.amount<.01,'return restores the ordinary scene before the next onset');
  assert.equal(after.stage,'onset');assert.equal(after.cycles,1);
  for(const key of ['amount','morph','fold','detail','finish'])assert.ok(Math.abs(after[key]-before[key])<.01,`${key} must not jump on a new cycle`);
});

test('off fades to an exact baseline, then a new activation starts a fresh onset',()=>{
  const {journey,settings}=harness();advance(journey,55);
  const peak=journey.diagnostics();settings.values.dmtMode=false;journey.update(.1);
  const fading=journey.diagnostics();assert.ok(fading.amount>0&&fading.amount<peak.amount);assert.equal(fading.stage,'return');
  assert.ok(fading.fold>0,'disabling must not snap the form while it is visible');
  const off=advance(journey,10);assert.equal(off.stage,'idle');assert.equal(off.amount,0);
  assert.equal(off.clock,0);assert.deepEqual(journey.uniforms.form.value.toArray(),[0,0,0,0]);
  settings.values.dmtMode=true;journey.update(.1);
  const next=journey.diagnostics();assert.equal(next.stage,'onset');assert.equal(next.cycles,0);assert.ok(next.elapsed<.11&&next.progress<.01);
});

test('pause freezes the entire arc, including a pending toggle and hold motion',()=>{
  const {journey,settings}=harness();advance(journey,30);const before=journey.diagnostics();
  settings.values.dmtMode=false;for(let i=0;i<60;i++)journey.update(.1,true);
  assert.deepEqual(journey.diagnostics(),before);
  journey.update(.1);assert.equal(journey.diagnostics().stage,'return');
  settings.values.dmtMode=true;settings.values.dmtEvolution='hold';advance(journey,2);const hold=journey.diagnostics();
  journey.update(10,true);assert.deepEqual(journey.diagnostics(),hold);
});

test('hold obeys the intensity slider while its form evolves without a cycle reset',()=>{
  const {journey,settings}=harness({dmtEvolution:'hold'}),first=advance(journey,5);
  assert.equal(first.stage,'hold');assert.ok(Math.abs(first.amount-.75)<.001);assert.equal(first.progress,0);
  const later=advance(journey,90);assert.equal(later.stage,'hold');assert.equal(later.cycles,0);
  assert.ok(Math.abs(later.morph-first.morph)>.1,'hold retains continuous coherent morphing');
  settings.values.dmtIntensity=.3;const dim=advance(journey,5);assert.ok(Math.abs(dim.amount-.3)<.001);
  settings.values.dmtIntensity=0;const zero=advance(journey,8);assert.equal(zero.amount,0);
});

test('frame rate and duration edits preserve progress and bounded independent channels',()=>{
  const fast=harness().journey,slow=harness().journey;
  const a=advance(fast,54,1/90),b=advance(slow,54,1/20);
  assert.ok(Math.abs(a.progress-b.progress)<1e-10);assert.equal(a.stage,b.stage);
  for(const key of ['amount','morph','fold','detail','finish'])assert.ok(Math.abs(a[key]-b[key])<.004,key);
  const {journey,settings}=harness();advance(journey,27);const old=journey.diagnostics();
  settings.values.dmtJourneyDuration=180;journey.update(0);assert.equal(journey.diagnostics().progress,old.progress);
  const next=advance(journey,18);assert.ok(Math.abs(next.progress-old.progress-.1)<1e-9);
  for(const value of journey.uniforms.form.value.toArray())assert.ok(value>=0&&value<=1);
});

test('malformed settings and long frames cannot poison or skip the sequence',()=>{
  const {journey,settings}=harness({dmtIntensity:NaN,dmtJourneyDuration:Infinity,dmtEvolution:'unexpected'});
  for(const delta of [NaN,Infinity,-5,undefined])journey.update(delta);
  let d=journey.diagnostics();assert.equal(d.clock,0);assert.equal(d.duration,90);assert.equal(d.evolution,'journey');
  journey.update(120);d=journey.diagnostics();assert.ok(d.elapsed<=.1&&d.stage==='onset');
  settings.values.dmtIntensity=99;settings.values.dmtJourneyDuration=-10;advance(journey,30);
  d=journey.diagnostics();assert.equal(d.duration,45);assert.ok(d.amount<=1.5&&d.amount>0);
  for(const value of Object.values(d).filter(v=>typeof v==='number'))assert.ok(Number.isFinite(value));
  for(const value of journey.uniforms.form.value.toArray())assert.ok(value>=0&&value<=1);
});
