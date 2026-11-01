// Rebuild the bundled excerpts from the CC BY 3.0 source, downloaded separately.
// node tools/prepare-engine-audio.mjs .cache/engine-audio/300zx-source.opus
// Provenance and the original creator's license are recorded in audio-credits.html.
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

const sourcePath=path.resolve(process.argv[2]||'.cache/engine-audio/300zx-source.opus');
const output=path.resolve('public/audio/engine');
const source=await fs.readFile(sourcePath);
const cuts=[
  {id:'startup',start:375.54,end:378.0,loop:false},
  {id:'idle',start:549.2,end:554.7,loop:true,crossfade:.08,baseRpm:780},
  {id:'acceleration',start:557.97,end:558.57,loop:true,crossfade:.045,baseRpm:3000},
];
const server=createServer((req,res)=>{
  if(req.url==='/source'){res.setHeader('Content-Type','audio/ogg');res.end(source);}
  else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Engine excerpt preparation</title>');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,
    ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
  const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}`);
  const clips=await page.evaluate(async cuts=>{
    const sampleRate=24000,decoder=new OfflineAudioContext(1,1,sampleRate);
    const original=await decoder.decodeAudioData(await(await fetch('/source')).arrayBuffer());
    const mono=new Float32Array(original.length);
    for(let c=0;c<original.numberOfChannels;c++){
      const data=original.getChannelData(c);for(let i=0;i<data.length;i++)mono[i]+=data[i]/original.numberOfChannels;
    }
    const results=[];
    for(const cut of cuts){
      const first=Math.floor(cut.start*sampleRate),last=Math.floor(cut.end*sampleRate);
      const raw=mono.slice(first,last),mean=raw.reduce((sum,value)=>sum+value,0)/raw.length;
      for(let i=0;i<raw.length;i++)raw[i]-=mean;
      const overlap=cut.loop?Math.round(cut.crossfade*sampleRate):0;
      const data=new Float32Array(raw.length-overlap);
      if(cut.loop){
        // Rotate past the first overlap, blending it into the tail. The final
        // sample then leads straight into the first: no periodic fade to silence.
        data.set(raw.subarray(overlap));
        for(let i=0;i<overlap;i++){
          const at=data.length-overlap+i,amount=(i+1)/overlap;
          data[at]=raw[at+overlap]*(1-amount)+raw[i]*amount;
        }
      }else{
        data.set(raw);
        for(let i=0;i<data.length;i++)data[i]*=Math.min(1,i/(sampleRate*.008),(data.length-1-i)/(sampleRate*.16));
      }
      let squares=0,peak=0;for(const value of data){squares+=value*value;peak=Math.max(peak,Math.abs(value));}
      const normalization=Math.min(.18/Math.sqrt(squares/data.length),.86/peak);
      for(let i=0;i<data.length;i++)data[i]*=normalization;
      const bytes=new Uint8Array(44+data.length*2),view=new DataView(bytes.buffer);
      const str=(at,text)=>{for(let i=0;i<text.length;i++)view.setUint8(at+i,text.charCodeAt(i));};
      str(0,'RIFF');view.setUint32(4,bytes.length-8,true);str(8,'WAVEfmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);
      view.setUint16(22,1,true);view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
      str(36,'data');view.setUint32(40,data.length*2,true);
      for(let i=0;i<data.length;i++)view.setInt16(44+i*2,Math.round(data[i]*32767),true);
      let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
      let derivative=0;for(let i=1;i<data.length;i++)derivative+=Math.abs(data[i]-data[i-1]);
      results.push({...cut,sampleRate,duration:data.length/sampleRate,peak:peak*normalization,rms:Math.sqrt(squares/data.length)*normalization,
        seam:Math.abs(data[0]-data.at(-1)),meanStep:derivative/(data.length-1),base64:btoa(binary)});
    }
    return results;
  },cuts);
  await fs.mkdir(output,{recursive:true});
  const metadata=[];
  for(const {base64,...clip}of clips){
    const file=`300zx-${clip.id}.wav`,bytes=Buffer.from(base64,'base64');
    await fs.writeFile(path.join(output,file),bytes);
    metadata.push({...clip,file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
  }
  await fs.writeFile(path.join(output,'sources.json'),JSON.stringify({
    title:'300zx VLOG #2 exhaust',creator:'Bruh DoIt',license:'CC BY 3.0',licenseUrl:'https://creativecommons.org/licenses/by/3.0/',
    originalUrl:'https://www.youtube.com/watch?v=L7KHDXrBl08',
    archiveUrl:'https://commons.wikimedia.org/wiki/File:Nissan_300ZX_-_engine_and_exhaust_sound_(YouTube_L7KHDXrBl08).opus',
    verifiedOn:'2026-10-31',verification:'Original YouTube description explicitly displays Creative Commons Attribution license (reuse allowed).',
    recording:'Modified Nissan 300ZX Z32; approximation for the Z31, not a verified 1985 VG30ET recording.',
    changes:'Engine-only excerpts; mono 24 kHz PCM, DC removal, level normalization, edge fades/startup and crossfaded loops. The app changes pitch and filters for the cabin.',
    baseRpmNote:'Authored playback tuning values; not measured engine telemetry.',
    originalSha256:createHash('sha256').update(source).digest('hex'),clips:metadata,
  },null,2)+'\n');
  console.log(JSON.stringify(metadata,null,2));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
