import test from 'node:test';
import assert from 'node:assert/strict';
import {createSongDirector,NSANE_DRIVE} from '../src/z31/songDrive.js';

const frame=(time,energy=.7,playing=true)=>({trackId:0,title:NSANE_DRIVE.title,status:'ready',playing,time,energy});
function settle(director,time,energy,seconds=45){let value;for(let i=0;i<seconds*60;i++)value=director.update(1/60,frame(time,energy));return {...value};}

test('measured passages change the treatment gradually and repeat on the media clock',()=>{
  const director=createSongDirector();
  const strong=settle(director,100,.77);
  const first={...director.update(1/60,frame(128,.43))};
  assert.equal(first.phase,'release');assert.ok(Math.abs(first.drive-strong.drive)<.003);
  const quiet=settle(director,128,.43);
  assert.ok(quiet.drive<strong.drive-.4);assert.ok(quiet.rain<strong.rain-.1);
  const peak=settle(director,196,.92);
  assert.ok(peak.drive>quiet.drive+.6);
  const fade=settle(director,232,.05);
  assert.equal(fade.phase,'release');assert.ok(fade.drive<.2);
  const repeat=settle(director,0,.36);
  assert.equal(repeat.phase,'intro');assert.ok(Math.abs(repeat.drive-.24)<.02);
});

test('pause holds the musical treatment, resume and seeks use actual playback time',()=>{
  const director=createSongDirector(),before=settle(director,100,.77);
  for(let i=0;i<600;i++)director.update(1/60,frame(130,0,false));
  const held=director.diagnostics();
  for(const key of ['energy','drive','rain','phase'])assert.equal(held[key],before[key]);
  assert.equal(held.mediaTime,100);
  director.update(1/60,frame(130,.43));
  assert.equal(director.diagnostics().phase,'release');
});

test('authored treatment releases for another file, radio, or explicit opt-out',()=>{
  const director=createSongDirector();
  assert.ok(director.update(.05,frame(0)));
  assert.equal(director.update(.05,{...frame(0),trackId:1}),null);
  assert.equal(director.update(.05,{...frame(0),status:'unavailable'}),null);
  assert.equal(director.update(.05,frame(0),false),null);
  assert.ok(director.update(.05,frame(0)));
});

test('a wallet reload restores the authored cassette by identity without trusting a copied title',()=>{
  const director=createSongDirector();
  assert.ok(director.update(.05,{...frame(20),trackId:7,cassetteId:'nsane-redux'}));
  assert.equal(director.update(.05,{...frame(20),trackId:0,cassetteId:'local-'+'a'.repeat(64)}),null);
});

test('the authored cassette keeps its driving pace through half-time passages without beat pumping',()=>{
  const director=createSongDirector(),open=settle(director,100,.77);
  assert.ok(open.targetSpeed>90,'Open-road passages should request expressway pace, despite the 95 BPM beat grid');
  const before=open.targetSpeed;
  for(let i=0;i<600;i++)director.update(1/60,frame(100,i%2));
  assert.ok(Math.abs(director.diagnostics().targetSpeed-before)<.01,'Individual kicks and energy spikes must not alter the authored pace');
  const change={...director.update(1/60,frame(125,.1))};
  assert.ok(Math.abs(change.targetSpeed-before)<.1,'A passage change must not jump the cruise target');
  const release=settle(director,125,.1);
  assert.ok(release.targetSpeed>70&&release.targetSpeed<82,'A release retains momentum while opening some breathing room');
  for(let i=0;i<180;i++)director.update(1/60,frame(170,1,false));
  assert.equal(director.diagnostics().targetSpeed,release.targetSpeed,'Pausing freezes pace along with the visual treatment');
  assert.ok(settle(director,170,.9).targetSpeed>94);
});
