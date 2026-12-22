// Regenerate the review maps from the same layouts used for road rendering and collision.
// No mesh approximation, new roads, or browser/GPU readback is introduced here.
import fs from 'node:fs/promises';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {createJourneyLayout,createJourneyMap} from '../src/z31/journeyLayout.js';
import {createEastPortDriveMap} from '../src/z31/eastPortLayout.js';
import {createYokohamaLayout} from '../src/z31/yokohama/route.js';

const root = new URL('../', import.meta.url);
const read = async path => JSON.parse(await fs.readFile(new URL(path, root), 'utf8'));
const output = new URL('public/atlas/', root);
const number = value => +value.toFixed(2);
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const journey = createJourneyLayout();
const journeyMap = createJourneyMap(journey);
const eastPort = createEastPortDriveMap(await read('public/east-port/kit-metadata.json'));
const geography = await read('src/z31/yokohama/map.json');
const yokohama = createYokohamaLayout(geography);
const alley = await read('evidence/cruise-map.json');
alley.grid = zlib.gunzipSync(Buffer.from(alley.grid, 'base64'));

function rasterRuns(map, value = 4) {
  const runs = [];
  for (let j = 0; j < map.resolution; j++) {
    for (let i = 0; i < map.resolution;) {
      if (map.grid[j * map.resolution + i] !== value) { i++; continue; }
      const start = i;
      while (i < map.resolution && map.grid[j * map.resolution + i] === value) i++;
      runs.push([map.center.x - map.size / 2 + start * map.cell, map.center.z - map.size / 2 + j * map.cell, (i - start) * map.cell, map.cell]);
    }
  }
  return runs;
}
function runBounds(runs) {
  return {minX:Math.min(...runs.map(r=>r[0])), maxX:Math.max(...runs.map(r=>r[0]+r[2])), minZ:Math.min(...runs.map(r=>r[1])), maxZ:Math.max(...runs.map(r=>r[1]+r[3]))};
}
const alleyRuns = rasterRuns(alley), eastRuns = rasterRuns(eastPort);
const alleyBounds=runBounds(alleyRuns),eastBounds=runBounds(eastRuns);
const alleySpan=Math.round(alleyBounds.maxZ-alleyBounds.minZ);
const eastSpan=Math.round(eastBounds.maxZ-eastBounds.minZ);
const palette = {background:'#071219', grid:'#14262d', land:'#10242a', water:'#0a1c29', road:'#45616b', free:'#62878a', route:'#9de2cf', local:'#d8b67d', text:'#e6eeea', muted:'#a1b5b8', line:'#304b54'};
const maps = [
  {id:'midnight-coast', title:'Midnight Coast', subtitle:'One world. Two routes. NSANE lives here too.', metric:`${(journey.routes.highway.length/1000).toFixed(2)} km`, metricLabel:'Expressway circuit', secondMetric:`${(journey.routes.city.length/1000).toFixed(2)} km`, secondLabel:'Local circuit · shared approach & return', bounds:journey.bounds, start:{x:.5,z:0}, axis:'−Z', href:'/?scene=journey&car=master', tag:'The most developed journey',
    description:'Harbor streets split into a local road or an elevated expressway, then reunite for the coastal return and bay overlook. NSANE is a music-led version of this same map.',
    limitations:'Both circuits share road. Their lengths must not be added to estimate unique road. Road corridors show the authored widths; shopfront obstacles remain active in the opening East Port block. Crossings in this overhead view can be at different elevations.',
    sources:['src/z31/journeyLayout.js','src/z31/journey.js','src/z31/eastPortLayout.js'],
    legend:[['route','Expressway + shared road'],['local','Local branch'],['free','Driveable overlook']],
    landmarks:[{x:.5,z:-110,label:'East Port',dx:25,dy:4},{x:130,z:-1150,label:'Bay Expressway',dx:0,dy:-14},{x:650,z:-400,label:'Coast return',dx:22,dy:0},{x:676,z:0,label:'Bay overlook',dx:20,dy:7}],
  },
  {id:'yokohama', title:'Yokohama Waterfront', subtitle:'Minato Mirai / Shinko', metric:`${(yokohama.length/1000).toFixed(2)} km`, metricLabel:'Guided waterfront circuit', secondMetric:'2.15 × 2.05 km', secondLabel:'Geographic extract · not a filled driveable area', bounds:yokohama.bounds, start:yokohama.spawn, axis:'N', href:'/?scene=yokohama&car=master', tag:'A real place to develop',
    description:'A closed guided circuit follows the waterfront streets, crosses International Bridge and passes Cosmo Clock 21. Other surveyed road corridors are present for manual exploration.',
    limitations:'The highlighted circuit is the supported guided route. Other roads are collision corridors, not certified full-car routes; some terminate at the extract boundary. A road crossing in plan does not establish a junction. Road widths include inferred values; bridge elevations are illustrative, not surveyed.',
    sources:['src/z31/yokohama/map.json','src/z31/yokohama/route.js','src/z31/yokohama/bridge.js'],
    attribution:geography.source.attribution, sourceDate:geography.source.dataTimestamp.slice(0,10),
    legend:[['route','Guided circuit'],['road','Other road corridors'],['water','Water / channel']],
    landmarks:[{x:-21.6,z:-318.1,label:'Cosmo Clock 21',dx:16,dy:-12},{x:-505.6,z:-233.2,label:'Landmark Tower',dx:-14,dy:28,anchor:'end'},{x:536.7,z:10.6,label:'Red Brick',dx:18,dy:3},{x:-45,z:-482,label:'International Bridge',dx:16,dy:-20}],
  },
  {id:'original-alley', title:'Original Alley', subtitle:'The upstream cyberpunk set', metric:`${alleySpan} m`, metricLabel:'Driveable north–south span', secondMetric:'Finite corridor', secondLabel:'A destination / detail showcase', bounds:alleyBounds, start:{x:0,z:0}, axis:'−Z', href:'/?scene=upstream&car=master', tag:'The most dressed street',
    description:'A dense, curved alley with a connected collision region. It is a short environment to explore and park in, rather than a continuous road circuit.',
    limitations:`This is the recorded runtime collision raster in evidence/cruise-map.json (${alley.cell.toFixed(3)} m cells), not a fresh GPU capture. The ${alleySpan} m measure is the occupied Z span, not a measured route length. Colored cells describe reachable ground for collision sampling, not guaranteed clearance for every car heading.`,
    sources:['evidence/cruise-map.json','src/z31/driveMap.js'],
    legend:[['free','Recorded reachable ground'],['route','Starting position']],
    landmarks:[],
  },
  {id:'east-port', title:'East Port', subtitle:'Three two-sided modular blocks', metric:`${eastSpan} m`, metricLabel:'Main street · end to end', secondMetric:`${eastPort.alleys.length} side alleys`, secondLabel:'Short service pockets · not a loop', bounds:eastBounds, start:{x:.5,z:0}, axis:'−Z', href:'/?scene=east-port&car=master', tag:'Reusable parts & a starting block',
    description:'A short straight street with service alleys. Midnight Coast already reuses this kit as its opening urban section, so retiring the standalone drive need not discard the work.',
    limitations:'The colored footprint comes directly from East Port’s collision grid with its authored obstacles removed. The driveable mask ends at both ends of the block. The much larger visible asphalt plane is not all driveable.',
    sources:['src/z31/eastPortLayout.js','public/east-port/kit-metadata.json'],
    legend:[['free','Driveable street & alleys'],['route','Starting position']],
    landmarks:[],
  },
];

function projection(map, box, commonScale) {
  const b=map.bounds, cx=(b.minX+b.maxX)/2, cz=(b.minZ+b.maxZ)/2;
  const scale=commonScale??Math.min((box.width-120)/(b.maxX-b.minX),(box.height-110)/(b.maxZ-b.minZ));
  return {scale,x:value=>box.x+box.width/2+(value-cx)*scale,z:value=>box.y+box.height/2+(value-cz)*scale};
}
function elevatedCrossings(segments){
  const crossings=[];
  for(let s=0;s<segments.length;s++)for(let t=s+1;t<segments.length;t++){
    const first=segments[s],second=segments[t];
    for(let i=1;i<first.samples.length;i++)for(let j=1;j<second.samples.length;j++){
      const a=first.samples[i-1],b=first.samples[i],c=second.samples[j-1],d=second.samples[j];
      const ax=b.x-a.x,az=b.z-a.z,bx=d.x-c.x,bz=d.z-c.z,denominator=ax*bz-az*bx;
      if(Math.abs(denominator)<1e-9)continue;
      const u=((c.x-a.x)*bz-(c.z-a.z)*bx)/denominator,v=((c.x-a.x)*az-(c.z-a.z)*ax)/denominator;
      if(u<0||u>1||v<0||v>1)continue;
      const y1=a.y+(b.y-a.y)*u,y2=c.y+(d.y-c.y)*v;
      if(Math.abs(y1-y2)<2.5)continue;
      const upper=y1>y2?first:second,lower=y1>y2?second:first;
      const dx=y1>y2?ax:bx,dz=y1>y2?az:bz,length=Math.hypot(dx,dz);
      crossings.push({x:a.x+ax*u,z:a.z+az*u,dx:dx/length,dz:dz/length,upper,lower});
    }
  }
  return crossings;
}
const coastOverpasses=elevatedCrossings(journey.segments);
function path(points,p,closed=false) {
  return points.map((v,i)=>`${i?'L':'M'}${number(p.x(v.x??v[0]))},${number(p.z(v.z??v[1]))}`).join('')+(closed?'Z':'');
}
function mapContent(map,box,{commonScale,labels=true}={}) {
  const p=projection(map,box,commonScale),parts=[];
  const stroke=(points,color,width,extra='')=>`<path d="${path(points,p)}" fill="none" stroke="${color}" stroke-width="${number(width)}" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`;
  const runs=map.id==='east-port'?eastRuns:map.id==='original-alley'?alleyRuns:null;
  if(map.id==='yokohama') {
    for(const land of geography.land??[])parts.push(`<path d="${path(land.points,p,true)}" fill="${palette.land}"/>`);
    for(const water of geography.water??[])parts.push(`<path d="${path(water.points,p,true)}" fill="${palette.water}"/>`);
    for(const s of yokohama.segments.filter(s=>s.id!=='waterfront'))parts.push(stroke(s.samples,palette.road,Math.max(.65,s.width*p.scale)));
    parts.push(stroke(yokohama.samples,palette.route,2.5));
  } else if(map.id==='midnight-coast') {
    for(const s of journey.segments)parts.push(stroke(s.samples,palette.road,s.width*p.scale));
    for(const bay of journey.parkingBays){
      parts.push(`<rect x="${number(p.x(bay.x-bay.width/2))}" y="${number(p.z(bay.z-bay.length/2))}" width="${number(bay.width*p.scale)}" height="${number(bay.length*p.scale)}" fill="${palette.free}"/>`);
      // The collision authority carves the kiosk and benches out of the apron.
      let obstacles='';const cell=.5;
      for(let x=bay.x-bay.width/2;x<bay.x+bay.width/2;x+=cell)for(let z=bay.z-bay.length/2;z<bay.z+bay.length/2;z+=cell){
        if(!journeyMap.isDrivable(x+cell/2,z+cell/2,{y:bay.y}))obstacles+=`M${number(p.x(x))},${number(p.z(z))}h${number(cell*p.scale)}v${number(cell*p.scale+.02)}h${number(-cell*p.scale)}Z`;
      }
      parts.push(`<path d="${obstacles}" fill="${palette.background}"/>`);
    }
    for(const s of journey.segments)parts.push(stroke(s.samples,s.id==='local'?palette.local:palette.route,2.5));
    // A high deck crossing a local street is not a choice of route. Break the
    // lower line under the bridge, using the source samples and elevations.
    for(const crossing of coastOverpasses){
      const halfSpan=crossing.lower.width*.65+6;
      const deck=[{x:crossing.x-crossing.dx*halfSpan,z:crossing.z-crossing.dz*halfSpan},{x:crossing.x+crossing.dx*halfSpan,z:crossing.z+crossing.dz*halfSpan}];
      parts.push(stroke(deck,palette.background,crossing.upper.width*p.scale+6,'style="stroke-linecap:butt"'));
      parts.push(stroke(deck,palette.road,crossing.upper.width*p.scale,'style="stroke-linecap:butt"'));
      parts.push(stroke(deck,palette.route,2.5,'style="stroke-linecap:butt"'));
    }
    const tunnel=journey.segments.find(s=>s.id==='highway').samples.filter(s=>s.covered);
    parts.push(stroke(tunnel,palette.text,4,'stroke-dasharray="2 5"'));
  } else {
    const d=runs.map(([x,z,w,h])=>`M${number(p.x(x))},${number(p.z(z))}h${number(w*p.scale)}v${number(h*p.scale+.03)}h${number(-w*p.scale)}Z`).join('');
    parts.push(`<path d="${d}" fill="${palette.free}"/>`);
  }
  parts.push(`<circle cx="${number(p.x(map.start.x))}" cy="${number(p.z(map.start.z))}" r="5" fill="${palette.background}" stroke="${palette.route}" stroke-width="2"/>`);
  if(labels)for(const landmark of map.landmarks)parts.push(`<circle cx="${number(p.x(landmark.x))}" cy="${number(p.z(landmark.z))}" r="2.8" fill="${palette.text}"/><text x="${number(p.x(landmark.x)+landmark.dx)}" y="${number(p.z(landmark.z)+landmark.dy)}" fill="${palette.text}" font-size="14" text-anchor="${landmark.anchor??'start'}" paint-order="stroke" stroke="${palette.background}" stroke-width="4" stroke-linejoin="round">${escape(landmark.label)}</text>`);
  const scaleMeters=commonScale?250:map.id==='midnight-coast'||map.id==='yokohama'?200:50, sx=box.x+24,sy=box.y+box.height-24,sw=scaleMeters*p.scale;
  parts.push(`<path d="M${sx},${sy-5}v5h${number(sw)}v-5" fill="none" stroke="${palette.muted}" stroke-width="1.5"/><text x="${sx}" y="${sy-12}" fill="${palette.muted}" font-size="12">${scaleMeters} m</text>`);
  parts.push(`<path d="M${box.x+box.width-35},${box.y+39}v-19m-4,5l4,-5l4,5" fill="none" stroke="${palette.muted}" stroke-width="1.5"/><text x="${box.x+box.width-35}" y="${box.y+58}" fill="${palette.muted}" font-size="12" text-anchor="middle">${map.axis}</text>`);
  return parts.join('');
}
function document(title,description,width,height,content) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc"><title id="title">${escape(title)}</title><desc id="desc">${escape(description)}</desc><rect width="100%" height="100%" fill="${palette.background}"/><g font-family="Arial, sans-serif">${content}</g></svg>`;
}
await fs.mkdir(output,{recursive:true});
for(const map of maps) {
  const attribution=map.attribution?`<text x="24" y="788" fill="${palette.muted}" font-size="11">${escape(map.attribution)} · ODbL 1.0 · ${map.sourceDate} local extract</text>`:'';
  const svg=document(`${map.title} drive map`,`${map.description} ${map.limitations}`,1000,800,mapContent(map,{x:0,y:0,width:1000,height:800})+attribution);
  await fs.writeFile(new URL(`${map.id}.svg`,output),svg);
}
let overview=`<text x="48" y="54" fill="${palette.muted}" font-size="15" letter-spacing="3">MIDNIGHT Z31 / DRIVE ATLAS</text><text x="48" y="100" fill="${palette.text}" font-size="35">The roads we have</text><text x="48" y="131" fill="${palette.muted}" font-size="16">All four panels share one scale. Detailed maps open in the atlas.</text>`;
maps.forEach((map,index)=>{
  const x=32+(index%2)*870,y=168+Math.floor(index/2)*740;
  overview+=`<path d="M${x},${y}h836" stroke="${palette.line}"/><text x="${x+16}" y="${y+35}" fill="${palette.text}" font-size="23">${escape(map.title)}</text><text x="${x+16}" y="${y+62}" fill="${palette.muted}" font-size="15">${escape(map.metric)} · ${escape(map.metricLabel)}</text>`;
  overview+=mapContent(map,{x,y:y+72,width:836,height:650},{commonScale:.275,labels:false});
});
overview+=`<text x="48" y="1665" fill="${palette.muted}" font-size="14">Mint line: guided circuit · Amber: local branch · Filled corridors: driveable ground / road masks · Ring: start</text><text x="48" y="1690" fill="${palette.muted}" font-size="13">NSANE uses Midnight Coast. Alley is a recorded collision raster. Geographic data © OpenStreetMap contributors (ODbL).</text>`;
await fs.writeFile(new URL('overview.svg',output),document('Midnight Z31 driveable areas at the same scale',maps.map(m=>`${m.title}: ${m.metric} ${m.metricLabel}`).join('; '),1772,1720,overview));
await fs.writeFile(new URL('manifest.json',output),JSON.stringify({maps:maps.map(map=>({...map,image:`/atlas/${map.id}.svg`})),overview:'/atlas/overview.svg',generatedFrom:'Current local route and collision authorities; regenerate with node tools/build-drive-atlas.mjs.'},null,2)+'\n');
console.log(`Built ${maps.length} maps and same-scale overview in ${fileURLToPath(output)}`);
