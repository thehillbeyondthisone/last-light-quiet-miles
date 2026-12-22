import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {origin,project,distance,roadGraph,isDrivable} from './geo.mjs';
import {rounded,clean,same,area,contains,clipLine,clipPolygon,coastLand} from './geometry.mjs';
import {download,bounds as queryBounds} from './download.mjs';

const target=new URL('../../src/z31/yokohama/map.json',import.meta.url);
const sourceUrl=new URL('./source.osm.json.gz',import.meta.url);
const restrictionUrl=new URL('./restrictions.osm.json',import.meta.url);
if(process.argv.includes('--download')){
  await download();
  await download({restrictionsOnly:true});
}
const sourceBytes=gunzipSync(await readFile(sourceUrl)),restrictionBytes=await readFile(restrictionUrl);
const source=JSON.parse(sourceBytes),restrictions=JSON.parse(restrictionBytes);
const graph=roadGraph(source.elements);
// Actual OSM nodes at Minatomirai-Odori, Keyaki-dori, Kokusai-Odori,
// Shinko, the Shinko Bridge approach, and Honcho-dori. Routing uses OSM topology.
const anchors=[286622491,283015882,281755053,283636180,3245776292,14106927736];
const edges=anchors.flatMap((id,index)=>graph.shortest(id,anchors[(index+1)%anchors.length]));
const nodeIds=[edges[0].from,...edges.map(edge=>edge.to)];
const routePoints=nodeIds.map(id=>rounded(project(graph.nodes.get(id))));
const routeLength=edges.reduce((total,edge)=>total+edge.length,0);
if(routeLength<3000||routeLength>5000||nodeIds[0]!==nodeIds.at(-1))throw new Error('Route must be a connected closed 3–5 km loop.');
const wayIds=new Set(edges.map(edge=>edge.way.id));
const relevantRestrictions=restrictions.elements.filter(relation=>relation.members?.some(m=>m.type==='way'&&wayIds.has(m.ref)));
for(const relation of relevantRestrictions){
  if(relation.members.some(m=>m.role==='via'&&m.type!=='node'))throw new Error(`Review via-way turn restriction ${relation.id} before shipping this route.`);
  const from=relation.members.find(m=>m.role==='from')?.ref,to=relation.members.find(m=>m.role==='to')?.ref,via=relation.members.find(m=>m.role==='via')?.ref;
  const restriction=relation.tags['restriction:motorcar']||relation.tags['restriction:motor_vehicle']||relation.tags.restriction;
  if(!restriction)continue;
  for(let i=0;i<edges.length;i++){
    const before=edges[(i+edges.length-1)%edges.length],after=edges[i];
    if(before.to===via&&before.way.id===from&&((restriction.startsWith('no_')&&after.way.id===to)||(restriction.startsWith('only_')&&after.way.id!==to)))throw new Error(`Route violates mapped turn restriction ${relation.id}.`);
  }
}
const bounds={minX:-1100,maxX:1050,minZ:-1150,maxZ:900};
const inside=p=>p[0]>=bounds.minX&&p[0]<=bounds.maxX&&p[1]>=bounds.minZ&&p[1]<=bounds.maxZ;
function widthInfo(tags){
  const explicit=Number.parseFloat(tags.width),lanes=Number.parseFloat(tags.lanes);
  if(explicit>1&&explicit<60)return {width:explicit,widthSource:'osm:width'};
  if(lanes>0&&lanes<12)return {width:Math.round((lanes*3.1+.6)*10)/10,widthSource:'inferred:osm-lanes-3.1m'};
  return {width:tags.oneway==='yes'?6.8:tags.highway==='residential'?6:8,widthSource:'inferred:road-class'};
}
function name(tags){return tags['name:en']||tags.name||'';}
const segments=[];
for(let i=0;i<edges.length;i++){
  const edge=edges[i],tags=edge.way.tags,previous=segments.at(-1);
  if(previous?.wayId===edge.way.id&&previous.direction===edge.direction)previous.endIndex=i+1;
  else segments.push({wayId:edge.way.id,name:name(tags),nameJa:tags.name||'',highway:tags.highway,oneway:tags.oneway||'no',direction:edge.direction,startIndex:i,endIndex:i+1,...widthInfo(tags),bridge:tags.bridge==='yes',maxspeed:Number.parseFloat(tags.maxspeed)||40});
}
const roads=[];
for(const way of source.elements.filter(isDrivable).sort((a,b)=>a.id-b.id)){
  for(const points of clipLine(way.geometry.map(project),bounds)){
    const length=points.slice(1).reduce((total,p,i)=>total+distance(p,points[i]),0);
    if(length<5)continue;
    roads.push({id:way.id,name:name(way.tags),highway:way.tags.highway,oneway:way.tags.oneway||'no',points,...widthInfo(way.tags),bridge:way.tags.bridge==='yes'});
  }
}
const buildings=[],pois=[];
function landmark(tags){
  if(tags.attraction==='big_wheel')return 'ferris-wheel';
  if(/ランドマークタワー/.test(tags.name||''))return 'landmark-tower';
  if(/赤レンガ/.test(tags.name||''))return 'red-brick';
  if(/パシフィコ/.test(tags.name||''))return 'pacifico';
  return null;
}
for(const way of source.elements.filter(e=>e.type==='way'&&e.tags?.building&&e.geometry).sort((a,b)=>a.id-b.id)){
  const points=clean(way.geometry.map(project));
  if(points.length<4||!same(points[0],points.at(-1)))continue;
  const center=points.slice(0,-1).reduce((v,p)=>[v[0]+p[0]/(points.length-1),v[1]+p[1]/(points.length-1)],[0,0]);
  if(!inside(center))continue;
  const tags=way.tags,levels=Number.parseFloat(tags['building:levels'])||null;
  const explicit=Number.parseFloat(tags.height),height=explicit>0?explicit:levels?levels*3.4:tags.building==='roof'?5.2:tags.building==='warehouse'?10:12;
  const minimumTag=Number.parseFloat(tags.min_height||tags['building:min_height']);
  const minimumLevel=Number.parseFloat(tags['building:min_level']||tags.min_level);
  const minHeight=minimumTag>=0?minimumTag:minimumLevel>=0?minimumLevel*3.4:tags.building==='roof'?Math.max(0,height-.7):0;
  const minHeightSource=minimumTag>=0?'osm:min_height':minimumLevel>=0?'inferred:osm-min-level-3.4m':tags.building==='roof'?'inferred:roof-thickness-0.7m':'inferred:ground-level';
  const kind=landmark(tags);
  if(kind)pois.push({id:way.id,name:name(tags),nameJa:tags.name||'',type:kind,x:rounded(center)[0],z:rounded(center)[1],height});
  if(kind==='ferris-wheel')continue;
  buildings.push({id:way.id,points,height:Math.round(height*10)/10,heightSource:explicit>0?'osm:height':levels?'inferred:osm-building-levels-3.4m':'inferred:building-type',minHeight:Math.round(minHeight*10)/10,minHeightSource,sourceHeight:tags['source:height']||null,layer:Number.parseFloat(tags.layer)||0,levels,name:name(tags),kind:kind||tags.building,colour:tags['building:colour']||null});
}
for(const node of source.elements.filter(e=>e.type==='node'&&e.lat&&e.tags?.name).sort((a,b)=>a.id-b.id)){
  const [x,z]=rounded(project(node));if(inside([x,z]))pois.push({id:node.id,name:name(node.tags),nameJa:node.tags.name,type:node.tags.tourism||node.tags.man_made||'place',x,z});
}
const coast=source.elements.filter(e=>e.tags?.natural==='coastline').sort((a,b)=>a.id-b.id);
// Join full coast ways before clipping so their true shared OSM endpoints remain.
const chains=coast.map(e=>({ids:[e.id],points:e.geometry.map(project)}));
let changed=true;
while(changed){changed=false;for(let i=0;i<chains.length&&!changed;i++)for(let j=0;j<chains.length;j++)if(i!==j&&same(chains[i].points.at(-1),chains[j].points[0])){
  chains[i].points.push(...chains[j].points.slice(1));chains[i].ids.push(...chains[j].ids);chains.splice(j,1);changed=true;break;
}}
const coastline=chains.flatMap(chain=>clipLine(chain.points,bounds).map(points=>({id:chain.ids.join('-'),points})));
const land=coastLand(coastline.map(c=>c.points),bounds).map((points,index)=>({id:`coast-land-${index}`,points}));
const water=[];
for(const element of source.elements.filter(e=>e.tags?.natural==='water').sort((a,b)=>a.id-b.id)){
  if(element.type==='way'){
    const points=clipPolygon(element.geometry.map(project),bounds);
    if(points.length>=4&&Math.abs(area(points))>100)water.push({id:element.id,name:name(element.tags),points});
  }else if(element.type==='relation'){
    const inner=element.members.filter(m=>m.role==='inner'&&m.geometry?.length).map(m=>m.geometry.map(project)).filter(points=>same(points[0],points.at(-1))).map(points=>clipPolygon(points,bounds)).filter(points=>points.length>=4&&Math.abs(area(points))>1);
    const parts=element.members.filter(m=>m.geometry?.length&&m.role!=='inner').map(m=>m.geometry.map(project));
    while(parts.length){
      const points=parts.shift();let match;
      while(!same(points[0],points.at(-1))&&(match=parts.findIndex(p=>same(points.at(-1),p[0])||same(points.at(-1),p.at(-1))))!==-1){
        const other=parts.splice(match,1)[0];if(!same(points.at(-1),other[0]))other.reverse();points.push(...other.slice(1));
      }
      if(!same(points[0],points.at(-1)))continue;
      const clipped=clipPolygon(points,bounds);if(clipped.length>=4&&Math.abs(area(clipped))>100)water.push({id:element.id,name:name(element.tags),points:clipped,holes:inner.filter(ring=>contains(clipped,ring[0]))});
    }
  }
}
const map={schemaVersion:1,origin,bounds,route:{name:'Minato Mirai / Shinko waterfront loop',closed:true,lengthMeters:Math.round(routeLength*10)/10,points:routePoints,nodeIds,segments,anchors},roads,buildings,coastline,land,water,pois,source:{attribution:'© OpenStreetMap contributors',license:'ODbL-1.0',licenseUrl:'https://opendatacommons.org/licenses/odbl/1-0/',copyrightUrl:'https://www.openstreetmap.org/copyright',dataTimestamp:source.osm3s.timestamp_osm_base,restrictionsTimestamp:restrictions.osm3s.timestamp_osm_base,queryBounds,projection:'Local equirectangular metres: x east, z south; R=6378137 m; origin latitude longitude above.',elevation:'No surveyed elevations in this extract. Renderer ground and bridge heights are illustrative.',sourceSha256:createHash('sha256').update(sourceBytes).digest('hex'),restrictionsSha256:createHash('sha256').update(restrictionBytes).digest('hex')}};
const report={lengthMeters:map.route.lengthMeters,closed:nodeIds[0]===nodeIds.at(-1),routeNodes:nodeIds.length,routeWays:wayIds.size,routeSegments:segments.length,roadPolylines:roads.length,buildings:buildings.length,landPolygons:land.length,waterPolygons:water.length,coastlineChains:coastline.length,pois:pois.length,turnRelationsChecked:restrictions.elements.length,relevantTurnRelations:relevantRestrictions.length,maxRouteEdgeMeters:Math.round(Math.max(...edges.map(e=>e.length))*10)/10,routeClasses:[...new Set(edges.map(e=>e.way.tags.highway))].sort(),landAreas:land.map(p=>Math.round(area(p.points))),buildingsOnLand:buildings.filter(b=>land.some(l=>contains(l.points,b.points[0]))).length,segments};
await writeFile(target,JSON.stringify(map)+'\n');
await writeFile(new URL('./report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
await writeFile(sourceUrl,gzipSync(sourceBytes,{level:9}));
console.log(JSON.stringify({...report,segments:undefined},null,2));
