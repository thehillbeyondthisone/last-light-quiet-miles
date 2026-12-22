// Metre-scale staging for the existing Coast road. Visible parts are built in
// Blender by author_coast_wayfinding.py; this file only supplies placement data.
import {bayListeningPose,createJourneyLayout,createJourneyMap} from './journeyLayout.js';

const pointAt=(segment,distance)=>{
  const samples=segment.samples;
  let i=1;while(i<samples.length-1&&samples[i].distance<distance)i++;
  const a=samples[i-1],b=samples[i],t=Math.max(0,Math.min(1,(distance-a.distance)/(b.distance-a.distance)));
  return {...a,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,distance:a.distance+(b.distance-a.distance)*t};
};
export function createCoastWayfindingPlan(layout=createJourneyLayout()){
  const segments=Object.fromEntries(layout.segments.map(s=>[s.id,s])),map=createJourneyMap(layout);
  const bay=layout.parkingBays.find(b=>b.id==='overlook');
  const parking=bayListeningPose(bay);
  const closest=segments.return.samples.reduce((best,p)=>Math.hypot(p.x-bay.x,p.z-bay.z)<Math.hypot(best.x-bay.x,best.z-bay.z)?p:best);
  const definitions=[
    {id:'departure',segment:'approach',distance:163,side:-1,width:3.3,height:1.35,lines:['EAST PORT','NIGHT CIRCUIT','TAKE THE LONG WAY'],accent:'mint'},
    {id:'fork',segment:'approach',distance:186,side:0,width:10.8,height:2.12,panelHeight:5.65,overlay:true,lines:['HARBOR','BAY EXPRESSWAY','2.6 km / LOCAL','4.5 km / TUNNEL'],accent:'mint'},
    {id:'tunnel-in',segment:'highway',distance:359,side:-1,width:3.2,height:1.18,lines:['BAY TUNNEL','130 m / LIGHTS ON'],accent:'amber'},
    {id:'tunnel-out',segment:'highway',distance:548,side:-1,width:2.3,height:.90,lines:['OPEN WATER','MIDNIGHT COAST'],accent:'mint'},
    {id:'bay-advance',segment:'return',distance:Math.max(400,closest.distance-150),side:-1,width:3.1,height:1.3,lines:['BAY REST','150 m / OPEN LATE'],accent:'mint'},
    {id:'bay-entrance',segment:'return',distance:closest.distance-47,side:-1,width:3.15,height:1.48,lines:['P / BAY REST','A PLACE TO LISTEN'],accent:'mint'},
    {id:'homeward',segment:'return',distance:segments.return.length-135,side:1,width:3.2,height:1.35,lines:['EAST PORT','WELCOME BACK'],accent:'amber'},
  ];
  const anchors=definitions.map(def=>{
    const segment=segments[def.segment],p=pointAt(segment,def.distance);
    let offset=def.overlay?0:def.side*(segment.width/2+3.4);
    // Furniture stays off every existing drivable surface at this height,
    // including the broad overlap between the road and overlook apron.
    let x=p.x+Math.cos(p.heading)*offset,z=p.z-Math.sin(p.heading)*offset;
    while(!def.overlay&&map.isDrivable(x,z,{y:p.y})&&Math.abs(offset)<60){offset+=def.side;x=p.x+Math.cos(p.heading)*offset;z=p.z-Math.sin(p.heading)*offset;}
    return {...def,x,y:p.y,z,heading:p.heading,offset,panelHeight:def.panelHeight??2.45};
  });
  // Keep the invitation beside the parked sightline, leaving the water ahead
  // unobstructed rather than turning the listening spot into a sign viewing bay.
  anchors.push({id:'bay-03',x:bay.x+bay.width/2+2.1,y:bay.y,z:parking.z+6,heading:-Math.PI/2,width:2.65,height:1.3,panelHeight:1.9,lines:['BAY 03','STAY A WHILE'],accent:'mint',segment:'overlook'});
  const home=segments.return,start=home.length-380,end=home.length-45,edgeChunks=[];
  const points=home.samples.filter(p=>p.distance>=start&&p.distance<=end);
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],index=Math.floor((a.distance-start)/45),id=`home-edge-${index}`;
    let chunk=edgeChunks.find(chunk=>chunk.id===id);
    if(!chunk){chunk={id,segment:'return',points:[],x:a.x,y:a.y,z:a.z,width:home.width};edgeChunks.push(chunk);}
    if(!chunk.points.length)chunk.points.push({...a});
    chunk.points.push({...b});
  }
  for(const chunk of edgeChunks){const center=chunk.points[Math.floor(chunk.points.length/2)];chunk.x=center.x;chunk.y=center.y;chunk.z=center.z;}
  return {version:1,anchors,edgeChunks,parking,apron:bay,
    sequence:['departure','fork','tunnel-in','tunnel-out','bay-advance','bay-entrance','bay-03','homeward'],
    source:'src/z31/journeyLayout.js',visibleGeometry:'Blender-authored coast-wayfinding.glb'};
}
