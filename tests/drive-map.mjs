// Renders the drivable-area map to evidence/drive-map.png (bright green drivable, dark green
// open but unreachable, red obstacle, orange inside a building shell, black off the ground
// plane; white cross = start, cyan = car footprint).
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
const url=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(url);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  const out=await page.evaluate(()=>{
    const r=window.__nightDrive.road,m=r.driveMap,n=m.resolution,cv=document.createElement('canvas');cv.width=cv.height=n;
    const ctx=cv.getContext('2d'),img=ctx.createImageData(n,n),colors=[[0,0,0],[25,60,35],[200,40,40],[230,140,30],[60,200,100],[40,40,70]];
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){const c=colors[m.grid[j*n+i]],p=(j*n+i)*4;img.data.set([...c,255],p);}
    ctx.putImageData(img,0,0);
    const px=x=>(x-m.center.x+m.size/2)/m.cell,pz=z=>(z-m.center.z+m.size/2)/m.cell;
    ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(px(0)-8,pz(0));ctx.lineTo(px(0)+8,pz(0));ctx.moveTo(px(0),pz(0)-8);ctx.lineTo(px(0),pz(0)+8);ctx.stroke();
    ctx.strokeStyle='#0ff';ctx.strokeRect(px(-.85),pz(-2.6),1.7/m.cell,4.5/m.cell);
    // Crop to the city footprint plus a margin so detail is readable.
    const b=r.cityBox,x0=Math.max(0,Math.floor(px(b.min.x-10))),z0=Math.max(0,Math.floor(pz(b.min.z-10))),x1=Math.min(n,Math.ceil(px(b.max.x+10))),z1=Math.min(n,Math.ceil(pz(b.max.z+10)));
    const crop=document.createElement('canvas');crop.width=x1-x0;crop.height=z1-z0;crop.getContext('2d').drawImage(cv,x0,z0,x1-x0,z1-z0,0,0,x1-x0,z1-z0);
    return {png:crop.toDataURL('image/png'),reachable:m.reachable,corridorEnds:m.corridorEnds,roadY:m.roadY,cell:m.cell,size:m.size,center:m.center.toArray(),counts:m.counts(),buildMs:r.driveMapMs,startFree:m.footprintFree(0,0,0),cityBox:[r.cityBox.min.toArray(),r.cityBox.max.toArray()]};
  });
  await fs.writeFile('evidence/drive-map.png',Buffer.from(out.png.split(',')[1],'base64'));delete out.png;
  console.log(JSON.stringify({...out,errors},null,1));
}finally{await browser.close();}
