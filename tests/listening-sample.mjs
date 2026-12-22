import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

// Tap the game's own destination in a disposable browser context. Only
// capture the original procedural radio, never the local cassette.
export async function prepareBroadcastCapture(page){
  await page.addInitScript(()=>{
    const connect=AudioNode.prototype.connect,masters=new WeakMap();
    AudioNode.prototype.connect=function(destination,...args){
      if(destination===this.context.destination&&!masters.has(this.context))masters.set(this.context,this);
      return connect.call(this,destination,...args);
    };
    // Capture only our procedural station and cabin in this fresh test
    // context. Do not access a microphone or capture other applications.
    window.sampleBroadcast=async()=>{
      const ctx=window.__nightDrive.audio.visualizerSource().context;
      const output=masters.get(ctx),stream=ctx.createMediaStreamDestination();
      const recorder=new MediaRecorder(stream.stream,{mimeType:'audio/webm;codecs=opus'});
      const done=new Promise(resolve=>recorder.ondataavailable=e=>resolve(e.data));
      output.connect(stream);recorder.start();
      await new Promise(r=>setTimeout(r,9500));
      recorder.stop();output.disconnect(stream);
      const blob=await done;
      const clip=await new OfflineAudioContext(1,1,16000).decodeAudioData(await blob.arrayBuffer());
      const pcm=new Int16Array(clip.length);
      for(let ch=0;ch<clip.numberOfChannels;ch++){
        const samples=clip.getChannelData(ch);
        for(let i=0;i<pcm.length;i++)pcm[i]+=Math.round(Math.max(-1,Math.min(1,samples[i]))*32766/clip.numberOfChannels);
      }
      const reader=new FileReader();
      return new Promise(resolve=>{reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(new Blob([pcm]));});
    };
  });
}

export async function recordBroadcast(page,file){
  const station=await page.evaluate(()=>{
    const s=window.__nightDrive.state;
    return s.source==='radio'&&s.band==='FM'&&s.FM===90.1;
  });
  assert.ok(station);
  const data=Buffer.from(await page.evaluate(()=>window.sampleBroadcast()),'base64');
  assert.ok(data.length>40000);
  const header=Buffer.alloc(44);
  header.write('RIFF');header.writeUInt32LE(data.length+36,4);header.write('WAVEfmt ',8);
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);
  header.writeUInt32LE(16000,24);header.writeUInt32LE(32000,28);header.writeUInt16LE(2,32);
  header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(data.length,40);
  await fs.writeFile(file,Buffer.concat([header,data]));
}
