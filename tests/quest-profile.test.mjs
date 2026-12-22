import test from 'node:test';
import assert from 'node:assert/strict';
import {isStandaloneQuest,applyQuestPerformanceDefaults} from '../src/platform/questProfile.js';

test('Quest Browser is detected without classifying PC Link or phones as standalone',()=>{
  assert.equal(isStandaloneQuest('Mozilla/5.0 (X11; Linux x86_64; Quest 3) OculusBrowser/154'),true);
  assert.equal(isStandaloneQuest('Chrome/154 Windows NT 10.0'),false);
  assert.equal(isStandaloneQuest('Chrome/154 Android Mobile'),false);
  assert.equal(isStandaloneQuest('OculusBrowser/154','?quest=0'),false);
  assert.equal(isStandaloneQuest('Chrome/154 Windows','?quest=1'),true);
});

test('standalone budgets preserve scene features and keep a repeatable opt-out',()=>{
  const profile={driveRainCount:3600,groundReflection:true,bloom:true};
  assert.equal(applyQuestPerformanceDefaults(profile,{userAgent:'Chrome Windows',search:''}),false);
  assert.deepEqual(profile,{driveRainCount:3600,groundReflection:true,bloom:true});
  assert.equal(applyQuestPerformanceDefaults(profile,{userAgent:'OculusBrowser',search:''}),true);
  assert.ok(profile.driveRainCount>0&&profile.driveRainCount<3600);
  assert.equal(profile.groundReflection,true);
  assert.equal(profile.bloom,true);
  assert.ok(profile.xrFramebufferScale<1&&profile.xrFramebufferScale>=.65);
  assert.equal(profile.xrFoveation,1);
  assert.equal(profile.xrTargetHz,72);
  assert.ok(profile.xrReflectionFrameSkip>4);
  assert.ok(profile.windshieldBeadCount>0);
  assert.ok(profile.milkdropUpdateHz>0);
  assert.ok(profile.unfoldingCityCount>0);
  assert.equal(profile.dmtFineDetail,false);
  assert.equal(profile.cabinTextureScale,.5);
});
