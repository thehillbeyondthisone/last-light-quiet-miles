// Local-only reference measurement. Decodes in Chromium's OfflineAudioContext;
// the source song is never copied into public/ or sent over the network.
// Usage: node tools/analyze-reference-song.mjs <song.mp3> [report.json]
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright-core';

const songPath=process.argv[2],reportPath=process.argv[3]||'evidence/reference-analysis.json';
if(!songPath)throw new Error('Provide the local song path.');
const bytes=await fs.readFile(songPath);
const source=await fs.readFile(new URL('../src/z31/musicAnalysis.js',import.meta.url),'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
let result;
try{
  const page=await browser.newPage();
  result=await page.evaluate(async({encoded,moduleSource})=>{
    const binary=atob(encoded),data=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)data[i]=binary.charCodeAt(i);
    const context=new OfflineAudioContext(1,1,11025),decoded=await context.decodeAudioData(data.buffer);
    const channels=Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i));
    const mono=new Float32Array(decoded.length);
    for(let i=0;i<mono.length;i++){for(const channel of channels)mono[i]+=channel[i]/channels.length;}
    const moduleURL=URL.createObjectURL(new Blob([moduleSource+'\nexport {fft};'],{type:'text/javascript'}));
    const {analyzeMusic,fft}=await import(moduleURL);
    URL.revokeObjectURL(moduleURL);
    const analysis=analyzeMusic(mono,decoded.sampleRate);
    const round=(value,digits=4)=>Number(value.toFixed(digits));
    const sr=decoded.sampleRate,N=2048,hop=1024,window=new Float64Array(N);
    for(let i=0;i<N;i++)window[i]=.5-.5*Math.cos(Math.PI*2*i/(N-1));
    const real=new Float64Array(N),imaginary=new Float64Array(N),windows=[];
    for(let start=0;start<mono.length;start+=sr*4){
      const end=Math.min(mono.length,start+sr*4);let square=0,peak=0;
      for(let i=start;i<end;i++){square+=mono[i]**2;peak=Math.max(peak,Math.abs(mono[i]));}
      let centroid=0,bassShare=0,highShare=0,flatness=0,frames=0;
      for(let frame=start;frame<end;frame+=hop){
        for(let i=0;i<N;i++){real[i]=(mono[frame+i]||0)*window[i];imaginary[i]=0;}
        fft(real,imaginary);
        let magnitude=0,weighted=0,bass=0,high=0,logSum=0,count=0;
        for(let bin=1;bin<N/2;bin++){
          const hz=bin*sr/N,m=Math.hypot(real[bin],imaginary[bin]);
          magnitude+=m;weighted+=m*hz;logSum+=Math.log(Math.max(1e-12,m));count++;
          if(hz>=35&&hz<180)bass+=m;
          if(hz>=2500)high+=m;
        }
        centroid+=weighted/Math.max(1e-12,magnitude);bassShare+=bass/Math.max(1e-12,magnitude);highShare+=high/Math.max(1e-12,magnitude);
        flatness+=Math.exp(logSum/count)/Math.max(1e-12,magnitude/count);frames++;
      }
      const first=Math.floor(start/sr/analysis.energyStep),last=Math.ceil(end/sr/analysis.energyStep);
      const energy=Array.from(analysis.energy.slice(first,last));
      windows.push({start:round(start/sr,2),end:round(end/sr,2),rms:round(Math.sqrt(square/(end-start))),peak:round(peak),
        phraseEnergy:round(energy.reduce((s,v)=>s+v,0)/Math.max(1,energy.length)),centroidHz:round(centroid/frames,1),bassMagnitudeShare:round(bassShare/frames),
        highMagnitudeShare:round(highShare/frames),spectralFlatness:round(flatness/frames)});
    }
    const changes=[];
    for(let i=1;i<windows.length;i++){
      const before=windows[i-1],after=windows[i];
      changes.push({time:after.start,energyDelta:round(after.phraseEnergy-before.phraseEnergy),centroidDeltaHz:round(after.centroidHz-before.centroidHz,1),
        score:round(Math.abs(after.phraseEnergy-before.phraseEnergy)+Math.abs(after.centroidHz-before.centroidHz)/3000)});
    }
    const localTempo=[];
    for(let start=0;start<mono.length;start+=sr*32){
      const chunk=mono.slice(start,Math.min(mono.length,start+sr*32));if(chunk.length<sr*12)break;
      const a=analyzeMusic(chunk,sr);localTempo.push({start:start/sr,end:round((start+chunk.length)/sr,2),bpm:a.bpm,confidence:round(a.confidence)});
    }
    return {duration:round(decoded.duration,3),decodedSampleRate:sr,decodedChannels:decoded.numberOfChannels,
      analysis:{status:analysis.status,bpm:analysis.bpm,confidence:round(analysis.confidence),phase:round(analysis.phase),beatCount:analysis.beatTimes.length,energyStep:analysis.energyStep},
      localTempo,windows,changeCandidates:changes.sort((a,b)=>b.score-a.score).slice(0,12).sort((a,b)=>a.time-b.time),
      energy:Array.from(analysis.energy,v=>round(v))};
  },{encoded:bytes.toString('base64'),moduleSource:source});
}finally{await browser.close();}
const report={file:path.basename(songPath),sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,
  method:{decoder:'Chromium OfflineAudioContext at 11025 Hz; channel-averaged mono',tempo:'Existing src/z31/musicAnalysis.js autocorrelation/onset estimator',
    texture:'4-second windows, 2048-point Hann FFT, 1024-sample hop; magnitude-weighted centroid, bass 35–180 Hz and highs above 2500 Hz, spectral flatness',
    limitations:['No human listening or genre recognition was performed.','Tempo confidence is the existing heuristic score, not a calibrated probability.','Half/double tempo may be musically equivalent.','Change candidates are measurement discontinuities, not verified verses or choruses.','Spectral statistics end at the decoded Nyquist frequency of 5512.5 Hz.']},...result};
await fs.mkdir(path.dirname(reportPath),{recursive:true});
await fs.writeFile(reportPath,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({reportPath,file:report.file,duration:result.duration,analysis:result.analysis,localTempo:result.localTempo,changeCandidates:result.changeCandidates},null,2));
