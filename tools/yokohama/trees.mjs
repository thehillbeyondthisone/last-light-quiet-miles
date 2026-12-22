// Run from the repository root. Only the projected coordinates of mapped trees
// ship with the scene. OSM node IDs deduplicate the two overlapping extracts.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {project} from './geo.mjs';
import {createYokohamaLayout} from '../../src/z31/yokohama/route.js';

const root='src/z31/yokohama/';
const map=JSON.parse(await readFile(root+'map.json','utf8'));
const layout=createYokohamaLayout(map);
const boxes={north:'139.6295,35.4518,139.6385,35.4593',south:'139.6320,35.4480,139.6445,35.4545'};
const trees=new Map();
await mkdir('.runtime',{recursive:true});
for(const [name,bbox] of Object.entries(boxes)){
  const path='.runtime/trees-'+name+'.json';
  if(process.argv.includes('--download')){
    const response=await fetch('https://api.openstreetmap.org/api/0.6/map.json?bbox='+bbox,
      {headers:{'User-Agent':'Z31-Yokohama-offline-import/1.0'}});
    if(!response.ok)throw Error(response.statusText);
    await writeFile(path,new Uint8Array(await response.arrayBuffer()));
  }
  const source=JSON.parse(await readFile(path,'utf8'));
  for(const node of source.elements)if(node.type==='node'&&node.tags?.natural==='tree'){
    trees.set(node.id,project(node).map(v=>Math.round(v*10)/10));
  }
}
const positions=[];
for(const [x,z] of trees.values()){
  // Remove points under the inferred road widths. Never relocate a tree.
  if(!layout.samples.some(p=>(x-p.x)**2+(z-p.z)**2<105**2))continue;
  const blocked=layout.segments.some(({samples,width})=>samples.some((p,i)=>{
    if(!i)return false;
    const a=samples[i-1],dx=p.x-a.x,dz=p.z-a.z;
    const t=Math.min(1,Math.max(0,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
    return (x-a.x-t*dx)**2+(z-a.z-t*dz)**2<((p.width??width)/2+.38)**2;
  }));
  if(!blocked)positions.push([x,z]);
}
const source={credit:'© OpenStreetMap contributors (ODbL 1.0)',license:'https://www.openstreetmap.org/copyright',
  query:'OSM API 0.6 map, natural=tree nodes',boxes};
await writeFile(root+'treePositions.json',JSON.stringify({source,positions})+'\n');
console.log({mapped:trees.size,retained:positions.length});
