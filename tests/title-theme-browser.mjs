// Render the same original title score in a browser offline audio graph.
// The WAV is a review copy. The game doesn't download a music file.
import {chromium} from 'playwright-core';
import {existsSync} from 'node:fs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const executablePath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
const browser=await chromium.launch({executablePath,headless:true,chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
try{
  const src=await readFile(new URL('../src/z31/titleTheme.js',import.meta.url));
  const page=await browser.newPage();
  const report=await page.evaluate(async url=>{
    const {renderTheme}=await import(url);
    const {buffer,seconds}=await renderTheme();
    const length=seconds*buffer.sampleRate;
    const stereo=new Int16Array(length*2);
    let peak=0,sum=0,seam=0,spread=0;
    for(let ch=0;ch<2;ch++){
      const samples=buffer.getChannelData(ch).subarray(length);
      seam=Math.max(seam,Math.abs(samples[0]-samples[length-1]));
      for(let i=0;i<length;i++){
        const v=samples[i];
        sum+=v*v;peak=Math.max(peak,Math.abs(v));
        stereo[i*2+ch]=Math.round(v*32767);
        if(ch)spread+=Math.abs(v-buffer.getChannelData(0)[length+i]);
      }
    }
    const bytes=new Uint8Array(stereo.buffer),chunks=[];
    for(let i=0;i<bytes.length;i+=24000)chunks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24000))));
    return {rate:buffer.sampleRate,seconds,peak,rms:Math.sqrt(sum/(length*2)),seam,spread:spread/length,pcm:chunks.join('')};
  },'data:text/javascript;base64,'+src.toString('base64'));
  const {pcm,...result}=report;
  console.log(result);
  assert.ok(result.seconds===24&&result.peak<.92&&result.rms>.01&&result.spread>.001&&result.seam<.02);
  const samples=Buffer.from(pcm,'base64'),header=Buffer.alloc(44);
  header.write('RIFF',0);header.writeUInt32LE(36+samples.length,4);header.write('WAVEfmt ',8);
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22);
  header.writeUInt32LE(result.rate,24);header.writeUInt32LE(result.rate*4,28);header.writeUInt16LE(4,32);
  header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(samples.length,40);
  await mkdir('evidence',{recursive:true});
  await writeFile('evidence/midnight-z31-theme.wav',Buffer.concat([header,samples]));
}finally{await browser.close();}
