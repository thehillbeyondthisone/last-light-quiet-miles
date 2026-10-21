import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeMusic,sampleMusicAnalysis,MUSIC_SAMPLE_RATE,MIN_MUSIC_BPM,MAX_MUSIC_BPM} from '../src/z31/musicAnalysis.js';

function pulseTrack({bpm=120,phase=.2,seconds=32,amplitude=.8}={}){
  const samples=new Float32Array(MUSIC_SAMPLE_RATE*seconds);
  let seed=31;
  for(let beat=phase;beat<seconds;beat+=60/bpm){
    const start=Math.round(beat*MUSIC_SAMPLE_RATE),length=Math.round(.07*MUSIC_SAMPLE_RATE);
    for(let i=0;i<length&&start+i<samples.length;i++){
      seed=(seed*1664525+1013904223)>>>0;
      const envelope=Math.exp(-i/MUSIC_SAMPLE_RATE*55);
      samples[start+i]+=amplitude*envelope*(Math.sin(i/MUSIC_SAMPLE_RATE*80*Math.PI*2)*.7+(seed/4294967296*2-1)*.3);
    }
  }
  return samples;
}

test('detects regular musical pulses at distinct tempos within the supported range',()=>{
  for(const bpm of [72,100,120,147]){
    const result=analyzeMusic(pulseTrack({bpm}));
    assert.equal(result.status,'ready',`status at ${bpm} BPM`);
    assert.ok(Math.abs(result.bpm-bpm)<1.1,`expected ${bpm}, got ${result.bpm}`);
    assert.ok(result.confidence>.25,`rhythmic confidence at ${bpm} BPM`);
    assert.ok(result.bpm>=MIN_MUSIC_BPM&&result.bpm<=MAX_MUSIC_BPM);
    assert.ok(result.energy.length<=Math.ceil(result.duration*2));
  }
});

test('beat pulses follow the imported song phase, seeks and repeat time',()=>{
  const phase=.37,result=analyzeMusic(pulseTrack({phase})),frame={beat:0,energy:0};
  sampleMusicAnalysis(result,phase+.025,frame);
  assert.ok(frame.beat>.65,`pulse near actual shifted beat: ${frame.beat}`);
  sampleMusicAnalysis(result,phase+.29,frame);assert.ok(frame.beat<.2);
  sampleMusicAnalysis(result,phase+10+.025,frame);assert.ok(frame.beat>.65);
  sampleMusicAnalysis(result,phase+.025,frame);assert.ok(frame.beat>.65,'repeat/seek returns to the media phase');
  assert.equal(sampleMusicAnalysis(result,phase+.025,frame),frame,'caller-owned frame is reused');
});

test('silence, non-rhythmic tone and short tracks do not fabricate tempo',()=>{
  for(const samples of [new Float32Array(MUSIC_SAMPLE_RATE*20),pulseTrack({seconds:3}),Float32Array.from({length:MUSIC_SAMPLE_RATE*16},(_,i)=>Math.sin(i/MUSIC_SAMPLE_RATE*220*Math.PI*2)*.2)]){
    const result=analyzeMusic(samples);assert.equal(result.status,'unavailable');assert.equal(result.bpm,null);assert.equal(result.confidence,0);
  }
});

test('analysis retains compact envelopes and timestamps, without decoded samples',()=>{
  const samples=pulseTrack(),result=analyzeMusic(samples),frame={};
  assert.deepEqual(Object.keys(result).sort(),['beatTimes','bpm','confidence','duration','energy','energyStep','phase','status']);
  assert.ok(result.beatTimes.byteLength+result.energy.byteLength<samples.byteLength/100);
  sampleMusicAnalysis(result,0,frame);assert.ok(frame.energy>=0&&frame.energy<=1);assert.ok(frame.beat>=0&&frame.beat<=1);
});

test('half/double ambiguity lowers confidence while keeping tempo bounded',()=>{
  const result=analyzeMusic(pulseTrack({bpm:180,seconds:40}));
  assert.equal(result.status,'ready');assert.ok(result.bpm>=MIN_MUSIC_BPM&&result.bpm<=MAX_MUSIC_BPM);
  assert.ok(Math.min(Math.abs(result.bpm-90),Math.abs(result.bpm-180))<1.2);
  assert.ok(result.confidence<=.73,'equally plausible metrical levels are not reported as certain');
  const pulsePeriod=60/180;
  for(const time of result.beatTimes){
    const phaseError=((time-.2+pulsePeriod/2)%pulsePeriod+pulsePeriod)%pulsePeriod-pulsePeriod/2;
    assert.ok(Math.abs(phaseError)<.045,'ambiguous half-time grid must still flash on actual onsets');
  }
});
