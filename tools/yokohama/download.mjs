import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';

export const bounds=[35.441,139.622,35.465,139.655];
export const query=`[out:json][timeout:90];
(
  way["highway"](${bounds.join(',')});
  way["building"](${bounds.join(',')});
  way["natural"="coastline"](${bounds.join(',')});
  way["natural"="water"](${bounds.join(',')});
  relation["natural"="water"](${bounds.join(',')});
  node["tourism"="attraction"](${bounds.join(',')});
  node["man_made"="tower"](${bounds.join(',')});
);
out body geom;`;

const endpoints=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter'];
export async function download({restrictionsOnly=false}={}){
  for(const endpoint of endpoints){
    try{
      console.log(`Requesting the Yokohama extract from ${endpoint}`);
      const requestQuery=restrictionsOnly?`[out:json][timeout:60];relation["type"="restriction"](${bounds.join(',')});out body;`:query;
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'Z31-Yokohama-offline-import/1.0'},body:new URLSearchParams({data:requestQuery}),signal:AbortSignal.timeout(120000)});
      if(!response.ok)throw new Error(`HTTP ${response.status}`);
      const body=await response.text();
      const data=JSON.parse(body);
      if(data.remark||!Array.isArray(data.elements))throw new Error(data.remark||'No OSM elements in response.');
      await writeFile(fileURLToPath(new URL(restrictionsOnly?'./restrictions.osm.json':'./source.osm.json.gz',import.meta.url)),restrictionsOnly?body:gzipSync(body,{level:9}));
      console.log(`Saved ${data.elements.length} elements, ${body.length} bytes, data timestamp ${data.osm3s?.timestamp_osm_base}.`);
      return data;
    }catch(error){console.error(`${endpoint}: ${error.message}`);}
  }
  throw new Error('All Overpass endpoints failed; the previous snapshot has been preserved.');
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await download({restrictionsOnly:process.argv.includes('--restrictions')});
