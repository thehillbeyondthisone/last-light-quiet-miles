import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {project,distance,isDrivable} from './geo.mjs';
import {contains} from './geometry.mjs';
import {createYokohamaLayout,sampleYokohamaRoute} from '../../src/z31/yokohama/route.js';

const map=JSON.parse(await readFile(new URL('../../src/z31/yokohama/map.json',import.meta.url)));
const source=JSON.parse(gunzipSync(await readFile(new URL('./source.osm.json.gz',import.meta.url))));
const ways=new Map(source.elements.filter(e=>e.type==='way').map(e=>[e.id,e]));
assert.deepEqual(map.route.points[0],map.route.points.at(-1));
assert.equal(map.route.nodeIds.length,map.route.points.length);
let checkedEdges=0;
for(const segment of map.route.segments){
  const way=ways.get(segment.wayId);assert.ok(way&&isDrivable(way),`Way ${segment.wayId} is a motor road.`);
  if(['yes','1','true'].includes(way.tags.oneway))assert.equal(segment.direction,1);
  if(way.tags.oneway==='-1')assert.equal(segment.direction,-1);
  for(let i=segment.startIndex;i<segment.endIndex;i++){
    const index=way.nodes.indexOf(map.route.nodeIds[i]);
    assert.notEqual(index,-1);assert.equal(way.nodes[index+segment.direction],map.route.nodeIds[i+1]);
    assert.ok(distance(project(way.geometry[index]),map.route.points[i])<.08);
    checkedEdges++;
  }
}
assert.equal(checkedEdges,map.route.points.length-1);

const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
function intersects(a,b,c,d){
  const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);
  return x*y<0&&z*w<0;
}
function overlaps(a,b){
  if(a.some(p=>contains(b,p))||b.some(p=>contains(a,p)))return true;
  for(let i=0;i<a.length;i++)for(let j=0;j<b.length-1;j++)if(intersects(a[i],a[(i+1)%a.length],b[j],b[j+1]))return true;
  return false;
}
const buildings=map.buildings.map(building=>({...building,
  minX:Math.min(...building.points.map(p=>p[0])),maxX:Math.max(...building.points.map(p=>p[0])),
  minZ:Math.min(...building.points.map(p=>p[1])),maxZ:Math.max(...building.points.map(p=>p[1])),
}));
const layout=createYokohamaLayout(map),crossings=new Map();
let samples=0;
for(let s=0;s<layout.length;s+=1){
  const p=sampleYokohamaRoute(layout,s);samples++;
  const rectangle=[[-2.3,-.95],[-2.3,.95],[2.3,.95],[2.3,-.95]].map(([forward,side])=>[
    p.x-Math.sin(p.heading)*forward+Math.cos(p.heading)*side,
    p.z-Math.cos(p.heading)*forward-Math.sin(p.heading)*side,
  ]);
  for(const building of buildings){
    if(p.x<building.minX-3||p.x>building.maxX+3||p.z<building.minZ-3||p.z>building.maxZ+3||!overlaps(rectangle,building.points))continue;
    if(!crossings.has(building.id))crossings.set(building.id,{id:building.id,kind:building.kind,fromMeters:s,toMeters:s,minimumClearanceMeters:building.minHeight-p.y,minHeightSource:building.minHeightSource,sourceHeight:building.sourceHeight});
    const crossing=crossings.get(building.id);crossing.toMeters=s;crossing.minimumClearanceMeters=Math.min(crossing.minimumClearanceMeters,building.minHeight-p.y);
    assert.ok(crossing.minimumClearanceMeters>=2.2,`Building ${building.id} obstructs the car footprint at ${s}m.`);
  }
}
const result={sourceEdgesVerified:checkedEdges,sourceRouteMeters:map.route.lengthMeters,drivingLineMeters:Math.round(layout.length*10)/10,carFootprintMeters:{length:4.6,width:1.9},sampleSpacingMeters:1,samples,requiredClearanceMeters:2.2,groundBuildingObstructions:0,overheadCrossings:[...crossings.values()]};
await writeFile(new URL('./clearance.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
