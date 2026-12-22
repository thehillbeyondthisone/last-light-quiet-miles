// Render the production stereo graph without speakers or a running game.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
  const page=await browser.newPage();
  const source=await readFile(new URL('../src/z31/mushroomDrift.js',import.meta.url));
  const result=await page.evaluate(async url=>{
    const {createMushroomDrift}=await import(url);
    const sr=16000,seconds=30,ctx=new OfflineAudioContext(2,sr*seconds,sr);
    const drift=createMushroomDrift(ctx,ctx.destination),source=ctx.createBufferSource();
    const input=ctx.createBuffer(2,sr,sr);
    for(let channel=0;channel<2;channel++){
      const samples=input.getChannelData(channel);
      for(let i=0;i<sr;i++){
        const phase=2*Math.PI*i/sr;
        samples[i]=.2*Math.sin(440*phase)+(channel?-.09:.09)*Math.sin(1300*phase);
      }
    }
    source.buffer=input;source.loop=true;source.connect(drift.input);source.start();
    const events=[];
    for(let time=2;time<=26;time+=.125){
      events.push(ctx.suspend(time).then(()=>{
        drift.update({clock:time,amount:time<26?1:0},100);
        return ctx.resume();
      }));
    }
    const output=await ctx.startRendering();await Promise.all(events);
    const left=output.getChannelData(0),right=output.getChannelData(1);
    const difference=second=>{
      let error=0;
      for(let ch=0;ch<2;ch++){
        const a=output.getChannelData(ch),b=input.getChannelData(ch);
        for(let i=0;i<sr;i++)error=Math.max(error,Math.abs(a[sr*second+i]-b[i]));
      }
      return error;
    };
    const balance=[],width=[];
    let peak=0;
    for(let start=3*sr;start<26*sr;start+=sr/4){
      let l=0,r=0,side=0,mid=0;
      for(let i=start;i<start+sr/4;i++){
        peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
        l+=left[i]**2;r+=right[i]**2;
        mid+=(left[i]+right[i])**2;side+=(left[i]-right[i])**2;
      }
      balance.push((l-r)/(l+r));width.push(Math.sqrt(side/mid));
    }
    return {initial:difference(1),settled:difference(29),peak,
      balance:[Math.min(...balance),Math.max(...balance)],width:[Math.min(...width),Math.max(...width)]};
  },'data:text/javascript;base64,'+source.toString('base64'));
  console.log(result);
  assert.ok(result.initial<1e-5&&result.settled<1e-5,'neutral mix preserves both channels');
  assert.ok(result.peak>0&&result.peak<.5,'finite, bounded output');
  assert.ok(result.balance[0]<-.05&&result.balance[1]>.05,'drifts across the stereo field');
  assert.ok(result.width[0]<.4&&result.width[1]>.5,'image narrows and widens');
}finally{await browser.close();}
