import {canvasTexture,seeded} from './visuals.js';
import {NoColorSpace} from 'three/webgpu';
export function createOriginalAtmosphereMaps(){
  const rand=seeded(31984);
  const albedo=canvasTexture(128,128,(c,w,h)=>{c.fillStyle='#25303c';c.fillRect(0,0,w,h);for(let i=0;i<7000;i++){const v=20+rand()*45;c.fillStyle=`rgba(${v},${v+6},${v+12},.4)`;c.fillRect(rand()*w,rand()*h,1,1);}}).texture;
  const roughness=canvasTexture(128,128,(c,w,h)=>{c.fillStyle='#929292';c.fillRect(0,0,w,h);for(let i=0;i<90;i++){const v=Math.round(22+rand()*90);c.fillStyle=`rgb(${v},${v},${v})`;c.beginPath();c.ellipse(rand()*w,rand()*h,4+rand()*22,2+rand()*9,rand()*Math.PI,0,Math.PI*2);c.fill();}}).texture;
  const normal=canvasTexture(128,128,(c,w,h)=>{c.fillStyle='rgb(128,128,255)';c.fillRect(0,0,w,h);for(let i=0;i<1500;i++){c.fillStyle=`rgb(${126+Math.floor(rand()*5)},${126+Math.floor(rand()*5)},255)`;c.fillRect(rand()*w,rand()*h,2,1);}}).texture;
  const splash=canvasTexture(320,64,(c)=>{c.fillStyle='#000';c.fillRect(0,0,320,64);for(let f=0;f<5;f++){const x=f*64+32,r=5+f*3;c.strokeStyle=`rgb(${240-f*34},${240-f*34},${240-f*34})`;c.lineWidth=1.2;c.beginPath();c.ellipse(x,48,r,r*.2,0,0,Math.PI*2);c.stroke();for(let i=0;i<9;i++){const angle=i/9*Math.PI*2;c.beginPath();c.moveTo(x+Math.cos(angle)*r*.4,48);c.quadraticCurveTo(x+Math.cos(angle)*r*1.1,36-f*3,x+Math.cos(angle)*r*1.3,43-f);c.stroke();}}}).texture;
  roughness.colorSpace=NoColorSpace;normal.colorSpace=NoColorSpace;
  return {albedo,roughness,normal,splash};
}
