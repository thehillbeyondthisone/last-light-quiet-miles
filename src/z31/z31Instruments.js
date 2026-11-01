// Original artwork measured visually against the 1984 Anniversary reference.
// No reference photograph is used as a runtime texture.
import {canvasTexture} from './visuals.js';
import {speedReading} from './state.js';

function segment(c,text,x,y,h,color){
  const w=h*.53,t=h*.095;
  const shapes=[[[t,0],[w-t,0],[w-2*t,t],[2*t,t]],[[w,0],[w,h*.46],[w-t,h*.42],[w-t,t]],[[w,h*.51],[w,h],[w-t,h-t],[w-t,h*.56]],[[t,h],[w-t,h],[w-2*t,h-t],[2*t,h-t]],[[0,h*.51],[t,h*.56],[t,h-t],[0,h]],[[0,0],[t,t],[t,h*.42],[0,h*.46]],[[t,h*.48],[w-t,h*.48],[w-2*t,h*.54],[2*t,h*.54]]];
  const codes={0:[0,1,2,3,4,5],1:[1,2],2:[0,1,6,4,3],3:[0,1,6,2,3],4:[5,6,1,2],5:[0,5,6,2,3],6:[0,5,6,4,2,3],7:[0,1,2],8:[0,1,2,3,4,5,6],9:[0,1,2,3,5,6]};
  c.save();c.transform(1,0,-.13,1,x+h*.13,y);
  [...String(text)].forEach((digit,i)=>shapes.forEach((poly,n)=>{c.beginPath();poly.forEach(([px,py],j)=>j?c.lineTo(px+i*(w+h*.14),py):c.moveTo(px+i*(w+h*.14),py));c.closePath();c.fillStyle=codes[digit]?.includes(n)?color:'#0b231b';c.fill();}));c.restore();
}

export function createZ31Instruments(){
  const display=canvasTexture(1536,640,null,{willReadFrequently:true}),c=display.ctx;let lastVisible=null;
  function text(value,x,y,size=23,color='#b5bbb5',bold=false){c.fillStyle=color;c.font=`${bold?'600 ':''}${size}px Arial, sans-serif`;c.fillText(value,x,y);}
  function line(x1,y1,x2,y2,color='#88918c',width=2){c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();}
  function arrow(x,y,right,lit){c.save();c.translate(x,y);c.scale(right?1:-1,1);c.beginPath();c.moveTo(-26,-10);c.lineTo(7,-10);c.lineTo(7,-20);c.lineTo(39,0);c.lineTo(7,20);c.lineTo(7,10);c.lineTo(-26,10);c.closePath();c.strokeStyle=lit?'#48d57e':'#9daba5';c.lineWidth=3;c.stroke();if(lit){c.fillStyle='#24c86b';c.fill();}c.restore();}
  function icon(kind,x,y,color='#bfc6bd'){
    c.save();c.translate(x,y);c.strokeStyle=color;c.lineWidth=3;c.beginPath();
    if(kind==='fuel'){c.rect(-12,-16,19,25);c.moveTo(-17,12);c.lineTo(10,12);c.moveTo(7,-12);c.lineTo(15,-9);c.lineTo(18,9);c.lineTo(24,9);c.lineTo(24,-7);c.lineTo(18,-14);}
    if(kind==='temp'){c.moveTo(0,-22);c.lineTo(0,4);c.moveTo(0,-15);c.lineTo(9,-15);c.moveTo(0,-7);c.lineTo(9,-7);for(let n=0;n<2;n++){c.moveTo(-20,11+n*8);c.bezierCurveTo(-10,0+n*8,-5,22+n*8,5,11+n*8);c.bezierCurveTo(13,2+n*8,16,17+n*8,23,11+n*8);}}
    if(kind==='oil'){c.moveTo(-25,-10);c.lineTo(13,-10);c.lineTo(8,7);c.lineTo(-15,7);c.closePath();c.moveTo(-10,-10);c.lineTo(-14,-21);c.lineTo(-3,-21);c.lineTo(2,-10);c.moveTo(13,-7);c.lineTo(28,-13);c.lineTo(24,-1);c.moveTo(28,4);c.lineTo(25,10);c.lineTo(31,10);c.closePath();}
    if(kind==='volt'){c.rect(-22,-11,44,28);c.moveTo(-15,-11);c.lineTo(-15,-18);c.moveTo(15,-11);c.lineTo(15,-18);c.moveTo(-15,0);c.lineTo(-5,0);c.moveTo(8,0);c.lineTo(18,0);c.moveTo(13,-5);c.lineTo(13,5);}
    if(kind==='door'){c.rect(-8,-17,16,34);c.moveTo(-8,-8);c.lineTo(-17,-14);c.lineTo(-17,8);c.lineTo(-8,5);c.moveTo(8,-8);c.lineTo(17,-14);c.lineTo(17,8);c.lineTo(8,5);}
    c.stroke();c.restore();
  }
  function draw(s,time){
    // Upload only when pixels change. Keep the original full-resolution face.
    // Gauge levels (0..1 of the 16-segment bars): fuel tank, coolant warm-up, oil pressure, volts.
    const fuel=s.fuel/72,temp=s.ignition?.18+.44*s.coolant:0,oil=s.oil,volt=Math.max(0,Math.min(1,(s.volts-8)/8));
    const bars=[fuel,temp,oil,volt].map(v=>Math.round(v*16));
    const miles=s.odometer/1609.344,tripMiles=(s.tripMode==='B'?s.tripB:s.trip)/1609.344,range=Math.round(s.fuel*.2642*s.avgMpg);
    const belt=s.ignition&&!s.beltL,door=s.doorL||s.doorR,bulbCheck=s.ignition&&s.driveTime<2;
    const limited=s.cruise&&Number.isFinite(s.cruiseSpeedLimit)&&s.cruiseSpeedLimit<s.targetSpeed-.5;
    const cruiseLabel=`SET ${speedReading(s.targetSpeed)}${limited?` / LIM ${speedReading(s.cruiseSpeedLimit)}`:' km/h'}`;
    const visible=[cruiseLabel,s.ignition,s.parked,s.lights===2,s.cruise,speedReading(s.speed),speedReading(s.targetSpeed),Math.round(s.rpm/100),Math.ceil(Math.min(60,s.rpm/7000*60)),tripMiles.toFixed(1),s.tripMode,Math.floor(miles),range,bars,belt,door,bulbCheck,s.gear,s.hazards&&Math.sin(time*8)>0].join('|');
    if(visible===lastVisible)return false;lastVisible=visible;
    const green=s.ignition?'#22ce78':'#113f2b',dim='#12372b';
    c.fillStyle='#080b0c';c.fillRect(0,0,1536,640);
    c.strokeStyle='#29312f';c.lineWidth=1;for(let x=45;x<1500;x+=38){c.beginPath();c.moveTo(x,128);c.lineTo(x,561);c.stroke();}for(let y=135;y<567;y+=38){c.beginPath();c.moveTo(25,y);c.lineTo(1505,y);c.stroke();}
    c.fillStyle='#111518';c.fillRect(0,0,1536,112);c.fillRect(0,570,1536,70);line(80,570,1450,570,'#59615d',3);
    const warnings=[{x:445,t:'SENSOR',on:!s.ignition},{x:523,t:'BRAKE',on:s.parked},{x:601,icon:'door',on:door},{x:838,t:'BELT',on:belt||bulbCheck},{x:916,t:'HEAD',on:s.lights===2},{x:994,t:'REAR',on:s.lights===2}];
    for(const a of warnings){c.fillStyle=a.on?(a.x<700?'#b53e32':'#c4712c'):'#251e19';c.fillRect(a.x,60,65,31);if(a.icon)icon(a.icon,a.x+32,76,a.on?'#181816':'#46332c');else text(a.t,a.x+5,82,a.t==='SENSOR'?13:16,a.on?'#171b15':'#46332c');}
    arrow(310,171,false,s.hazards&&Math.sin(time*8)>0);arrow(1075,171,true,s.hazards&&Math.sin(time*8)>0);
    c.strokeStyle='#a0a79f';c.lineWidth=2;c.strokeRect(445,134,377,119);
    const speed=String(speedReading(s.speed));segment(c,speed,654-(speed.length-1)*56,143,84,green);text('km/h',723,213,25,green,true);
    for(let i=0;i<5;i++){c.fillStyle=green;c.fillRect(490+i*68,237,4,5);}text('SPEED',329,245,28,'#b4bcb7',true);
    text('CRUISE CONT.',914,231,18,'#c0c8bd',true);c.strokeStyle=s.cruise?green:'#a6b0a8';c.lineWidth=3;c.beginPath();c.arc(1066,225,13,0,Math.PI*2);c.stroke();
    if(s.ignition)text(cruiseLabel,914,258,limited?15:18,s.cruise?green:'#7d9588');
    line(285,274,1078,274,'#a4ada5');
    text('FUEL',139,284,24,'#a9b1aa',true);icon('fuel',260,273);c.fillStyle=s.ignition&&(fuel<.12||bulbCheck)?'#d0522e':'#251e1b';c.fillRect(249,233,13,13);
    const gx=169,gy=338,gh=180;c.strokeStyle=green;c.lineWidth=2;c.strokeRect(gx-9,gy-12,84,gh+20);
    for(let i=0;i<16;i++){c.fillStyle=i<bars[0]&&s.ignition?green:dim;c.fillRect(gx,gy+gh-13-i*11,38,8);}line(gx+46,gy-5,gx+46,gy+gh+3,green,2);text('F',gx+55,gy+12,24,green);text('½',gx+55,gy+96,20,green);text('E',gx+55,gy+gh,24,green);
    line(80,548,276,548);text('GAL.',88,569,18);text('UNLEADED FUEL ONLY',88,586,11);
    c.fillStyle='#060a0b';c.fillRect(452,309,96,55);segment(c,String(Math.round(s.rpm/100)),488,315,43,green);text('x100r/min',558,354,22);
    const envelope=x=>{const u=(x-444)/596,t=Math.min(u/.82,1);return 503-(29+137*(3*t*t-2*t*t*t))+Math.max(0,u-.82)**2*1200;};
    c.strokeStyle='#aab4ab';c.lineWidth=2;c.beginPath();c.moveTo(435,510);c.lineTo(435,551);c.lineTo(1052,551);c.lineTo(1052,380);c.stroke();
    c.strokeStyle='#d94e2e';c.lineWidth=4;c.beginPath();for(let i=0;i<=60;i++){const x=444+i*9.9,y=envelope(x);i?c.lineTo(x,y):c.moveTo(x,y);}c.stroke();
    for(let i=0;i<60;i++){const x=448+i*9.9,top=envelope(x)+12;for(let y=534;y>top;y-=12){c.fillStyle=s.ignition&&i<Math.min(60,s.rpm/7000*60)?green:dim;c.fillRect(x,y,5,8);}}
    text('TACH',315,546,26,'#b7c1b6',true);
    [['0.5',448],['1',542],['2',670],['3',802],['4',882],['5',939],['6',988],['7',1030]].forEach(([v,x])=>text(v,x,581,27,Number(v)>=6?'#d14c32':'#b5c0b6',true));text('x1000r/min',1058,578,19,'#b6beb4');
    for(const [i,kind] of ['temp','oil','volt'].entries()){
      // Warning squares: overheating, low oil pressure, charging fault (and the start-up bulb check).
      const warn=s.ignition&&(bulbCheck||[s.coolant>.97&&s.rpm>5000,s.oil<.15,s.volts<12.6][i]);
      const x=1160+i*91;icon(kind,x+22,273);c.fillStyle=warn?'#d0522e':'#3c2928';c.fillRect(x+17,232,12,12);line(x-16,303,x+70,303);
      c.strokeStyle=green;c.lineWidth=2;c.strokeRect(x-11,332,79,190);line(x+31,337,x+31,515,green,2);
      const amount=s.ignition?bars[i+1]:0;for(let n=0;n<16;n++){c.fillStyle=n<amount?green:dim;c.fillRect(x-3,505-n*10,29,7);}
      const values=[['270','','120'],['90','45','0'],['16','10','']][i];values.forEach((v,n)=>text(v,x+37,350+n*77,18,green));
      text(['°F','lb/in²','V'][i],x+2,577,22);
    }
    c.fillStyle='#101417';c.fillRect(57,596,252,34);c.strokeStyle='#5d6a63';c.strokeRect(70,601,229,26);text(String(Math.floor(miles)).padStart(6,'0').split('').join(' '),82,621,17,'#858f84');text('MILE',249,621,11,'#889285');
    // Trip A/B (miles, tenths) and estimated range to empty from trip-average economy.
    const tripText=(Math.floor(tripMiles*10)/10).toFixed(1).replace('.','');
    c.fillStyle='#04090a';c.fillRect(1120,583,350,49);segment(c,tripText,1240,587,21,green);text('A',1135,603,13,s.tripMode==='A'?green:dim);text('B',1329,603,13,s.tripMode==='B'?green:dim);text('TRIP',1352,603,13,green);line(1122,611,1475,611);text('RANGE',1150,635,12,green);segment(c,String(range),1261,616,20,green);text('MILE',1350,635,12,green);
    text(s.gear,1415,606,22,s.ignition?'#e8e2c8':dim,true);
    display.texture.needsUpdate=true;return true;
  }
  return{...display,draw};
}
