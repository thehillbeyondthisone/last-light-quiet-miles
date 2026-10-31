import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const results=[];
function streakShapes(values,width=960,height=600){
  const seen=new Uint8Array(width*height),threshold=.0005,shapes=[];
  let litPixels=0,radiance=0,maxAlpha=0;
  for(let i=0;i<seen.length;i++){const a=values[i*4+3];if(a>threshold)litPixels++;maxAlpha=Math.max(maxAlpha,a);radiance+=values[i*4]+values[i*4+1]+values[i*4+2];}
  for(let origin=0;origin<seen.length;origin++){
    if(seen[origin]||values[origin*4+3]<=threshold)continue;
    const pending=[origin],points=[];seen[origin]=1;
    while(pending.length){const p=pending.pop(),x=p%width,y=Math.floor(p/width);points.push([x,y]);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=x+dx,ny=y+dy,n=ny*width+nx;if(nx>=0&&nx<width&&ny>=0&&ny<height&&!seen[n]&&values[n*4+3]>threshold){seen[n]=1;pending.push(n);}}
    }
    if(points.length<4||points.length>120)continue;
    const mx=points.reduce((v,p)=>v+p[0],0)/points.length,my=points.reduce((v,p)=>v+p[1],0)/points.length;
    let xx=0,yy=0,xy=0;for(const [x,y] of points){xx+=(x-mx)**2;yy+=(y-my)**2;xy+=(x-mx)*(y-my);}
    const angle=.5*Math.atan2(2*xy,xx-yy),major=(xx+yy+Math.sqrt((xx-yy)**2+4*xy*xy))/points.length/2;
    shapes.push({horizontal:Math.abs(Math.cos(angle)),length:Math.sqrt(major),pixels:points.length});
  }
  return{finite:values.every(Number.isFinite),litPixels,radiance,maxAlpha,count:shapes.length,
    horizontal:shapes.reduce((v,p)=>v+p.horizontal,0)/Math.max(1,shapes.length),
    meanLength:shapes.reduce((v,p)=>v+p.length,0)/Math.max(1,shapes.length),
    lengthRange:shapes.length?[Math.min(...shapes.map(p=>p.length)),Math.max(...shapes.map(p=>p.length))]:[0,0]};
}
try{
  for(const backend of ['webgpu','webgl']){
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.log(e.message);});
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text());}});
    const base=process.env.RAIN_TEST_URL||'http://127.0.0.1:5199';
    await page.goto(`${base}/tests/rain-scene.html${backend==='webgl'?'?webgl':''}`);
    await page.waitForFunction(()=>window.rainScene?.diagnostics().frames>80,null,{timeout:120000});
    const result=await page.evaluate(async()=>{
      const a=window.rainScene,T=a.THREE;a.stop();
      const read=async attr=>new Float32Array(await a.renderer.getArrayBufferAsync(attr));
      const xyz=async attr=>{const data=await read(attr);return attr.itemSize===4?data.filter((v,i)=>i%4!==3):data;};
      const positions=await xyz(a.rain.positionAttribute),velocities=await xyz(a.rain.velocityAttribute),impacts=await read(a.rain.splashPositionAttribute);
      const pixels=await a.renderer.readRenderTargetPixelsAsync(a.height.renderTarget,0,0,256,256);
      const value=v=>pixels instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v;
      let penetrating=0,elevatedImpacts=0,activeImpacts=0,minVelocity=100,maxVelocity=0;
      const center=a.height.collision.position;
      for(let i=0;i<positions.length;i+=3){
        const x=positions[i],y=positions[i+1],z=positions[i+2],u=(x-center.x)/40+.5,v=(z-center.z)/40+.5;
        if(u>=0&&u<1&&v>=0&&v<1){const floor=value(pixels[((255-Math.floor(v*256))*256+Math.floor(u*256))*4+1]);if(y<floor-.12)penetrating++;}
        minVelocity=Math.min(minVelocity,-velocities[i+1]);maxVelocity=Math.max(maxVelocity,-velocities[i+1]);
      }
      for(let i=0;i<impacts.length;i+=4){if(impacts[i+3]<.6){activeImpacts++;if(impacts[i+1]>1)elevatedImpacts++;}}
      const before=Array.from(positions);a.step(1/60);
      const after=await xyz(a.rain.positionAttribute);
      return{...a.diagnostics(),finite:[...positions,...velocities,...impacts].every(Number.isFinite),
        moving:after.some((v,i)=>Math.abs(v-before[i])>.001),penetrating,activeImpacts,elevatedImpacts,minVelocity,maxVelocity};
    });
    await page.screenshot({path:`evidence/rain-${backend}-verified.png`});
    result.motion={};
    for(const [name,options] of [['parked',{speed:0}],['forward',{speed:27}],['side',{speed:27,side:true}]]){
      const pixels=await page.evaluate(options=>window.rainScene.motionProbe(options),options);
      result.motion[name]=streakShapes(pixels);
    }
    result.errors=errors;results.push(result);console.log(JSON.stringify(result));
    assert.equal(result.backend,backend==='webgpu'?'WebGPU':'WebGL2');
    assert.ok(result.secureContext&&result.finite&&result.moving);
    assert.equal(result.penetrating,0);assert.ok(result.activeImpacts>0&&result.elevatedImpacts>0);
    assert.ok(result.minVelocity>=5&&result.maxVelocity<10);assert.deepEqual(errors,[]);
    assert.ok(Object.values(result.motion).every(v=>v.finite&&v.litPixels>50&&v.count>=2),'all camera-relative motion probes must render finite rain');
    assert.ok(result.motion.forward.horizontal>result.motion.parked.horizontal+.035,'forward speed must fan streaks away from their parked vertical direction');
    assert.ok(result.motion.side.horizontal>result.motion.forward.horizontal+.10,'looking sideways at speed must project the travel direction sideways');
    assert.ok(result.motion.forward.lengthRange[1]>result.motion.forward.lengthRange[0]*1.7,'rain exposure must retain a varied streak length distribution');
    await page.evaluate(()=>{const a=window.rainScene;a.rain.setSurfaceVelocity(0,27);a.rain.setWind(1.8,27.5);a.step(0);});
    await page.screenshot({path:`evidence/rain-${backend}-speed-verified.png`});
    await page.close();
  }
}finally{
  await fs.writeFile('evidence/rain-gpu-tests.json',JSON.stringify(results,null,2));await browser.close();
}
