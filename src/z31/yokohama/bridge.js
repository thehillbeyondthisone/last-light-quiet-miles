import * as THREE from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const WAY_IDS = [25831182, 25758205]; // Shinko-bound, then Minato Mirai-bound.
const DECK_HEIGHT = 4.65;
const RAMP_LENGTH = 92;
const INNER_EDGE = 4.25;
const OUTER_EDGE = 8.35;
const RAIL_HEIGHT = {inner:.80, outer:1.00};
const HANDRAIL_WIDTH = .09;
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const mix = (a,b,t) => a + (b-a)*t;
const smooth = (t) => {t = clamp(t,0,1); return t*t*(3-2*t);};
const readPoint = p => Array.isArray(p) ? {x:p[0],z:p[1],y:p[2] ?? 0} : p;

function roadPath(road) {
  const path = road.points.map(readPoint);
  let distance = 0;
  return path.map((p,i) => {
    if (i) distance += Math.hypot(p.x-path[i-1].x,p.z-path[i-1].z);
    return {...p,distance};
  });
}

function deckPath(road) {
  const path = roadPath(road);
  const length = path.at(-1).distance;
  const stations = new Set(path.map(p=>p.distance));
  const bays = Math.ceil(length/3.6);
  for (let i=0;i<=bays;i++) stations.add(length*i/bays);
  // Original way vertices keep the rails on the surveyed curve. Each station
  // uses a bisected normal so adjacent runs meet at the same post.
  const samples = [...stations].sort((a,b)=>a-b).filter((d,i,ds)=>i===0 || d-ds[i-1]>.02).map(d=>{
    let i=1;
    while (i<path.length-1 && path[i].distance<d) i++;
    const a=path[i-1], b=path[i], t=(d-a.distance)/(b.distance-a.distance);
    return {x:mix(a.x,b.x,t),z:mix(a.z,b.z,t)};
  });
  return samples.map((p,i)=>{
    const a=samples[Math.max(0,i-1)], b=samples[Math.min(i+1,samples.length-1)];
    const len=Math.hypot(b.x-a.x,b.z-a.z);
    // Both OSM ways point with traffic. Their footways lie to the left.
    return {...p,nx:(b.z-a.z)/len,nz:(a.x-b.x)/len};
  });
}

function findRouteDistance(samples, point) {
  let best = Infinity, distance = 0;
  for (const p of samples) {
    const delta = Math.hypot(p.x-point.x,p.z-point.z);
    if (delta < best) {best=delta; distance=p.distance;}
  }
  return distance;
}

/** The two GIS carriageways, an illustrative deck grade, and their static bridge furniture. */
export function createInternationalBridge(mapData) {
  const decks = WAY_IDS.map(id=>mapData.roads?.find(road=>road.id===id && road.bridge));
  if (decks.some(road=>!road || road.points.length<2)) return null;
  const paths = decks.map(deckPath);
  const forward=paths[0], backward=paths[1];
  const start={x:(forward[0].x+backward.at(-1).x)/2,z:(forward[0].z+backward.at(-1).z)/2};
  const end={x:(forward.at(-1).x+backward[0].x)/2,z:(forward.at(-1).z+backward[0].z)/2};
  const length=Math.hypot(end.x-start.x,end.z-start.z);
  const dx=(end.x-start.x)/length, dz=(end.z-start.z)/length;
  const stations={approach:0,entry:0,midspan:0,exit:0};

  function elevation(x,z) {
    const s=(x-start.x)*dx+(z-start.z)*dz, across=Math.abs((x-start.x)*dz-(z-start.z)*dx);
    // The first and last 18 m of the tagged ways run above the banks. The
    // 4.65 m crest and approach slopes are art-directed, without source DEM.
    const along=smooth((Math.min(s,length-s)+RAMP_LENGTH)/(RAMP_LENGTH+18));
    return DECK_HEIGHT*along*(1-smooth((across-29)/38));
  }

  function applyToLayout(layout) {
    const lines=new Set([layout.samples,layout.centerlineSamples,...layout.segments.map(s=>s.samples)]);
    for (const samples of lines) {
      for (const p of samples) p.y=elevation(p.x,p.z);
      for (let i=0;i<samples.length;i++) {
        const a=samples[Math.max(0,i-1)], b=samples[Math.min(samples.length-1,i+1)];
        samples[i].pitch=Math.atan2(b.y-a.y,Math.hypot(b.x-a.x,b.z-a.z));
      }
    }
    stations.entry=findRouteDistance(layout.samples,forward[0]);
    stations.exit=findRouteDistance(layout.samples,forward.at(-1));
    stations.midspan=(stations.entry+stations.exit)/2;
    stations.approach=Math.max(0,stations.entry-65);
    layout.spawn.roadHeight=layout.samples[0].y;
    layout.internationalBridge=bridge;
  }

  function gradeRoad(road) {
    const raw=road.points.map(readPoint);
    const reach=RAMP_LENGTH+68;
    if (raw.every(p=>p.x<Math.min(start.x,end.x)-reach) || raw.every(p=>p.x>Math.max(start.x,end.x)+reach) ||
        raw.every(p=>p.z<Math.min(start.z,end.z)-reach) || raw.every(p=>p.z>Math.max(start.z,end.z)+reach)) return road;
    let affected=false;
    const points=[];
    for (let i=1;i<raw.length;i++) {
      const a=raw[i-1], b=raw[i];
      // Long OSM edges need intermediate vertices for the approach profile.
      const steps=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/4));
      for (let j=i===1?0:1;j<=steps;j++) {
        const t=j/steps,x=mix(a.x,b.x,t),z=mix(a.z,b.z,t),y=elevation(x,z);
        if(y>.001) affected=true;
        points.push([x,z,y]);
      }
    }
    return affected ? {...road,points,elevation} : road;
  }

  function createScenery() {
    const group=new THREE.Group();
    group.name='Yokohama / International Bridge';
    // The city's Nishi Ward bridge guide describes the blue and white finish
    // and a width of 12.6 m. The outer footway runs along the two-lane deck.
    const colors={
      slab:new THREE.MeshStandardMaterial({name:'Bridge / concrete and walkway',color:0x788789,roughness:.78}),
      girder:new THREE.MeshStandardMaterial({name:'Bridge / deep blue girders',color:0x195878,roughness:.49,metalness:.32}),
      rail:new THREE.MeshStandardMaterial({name:'Bridge / blue enamel handrail',color:0x3c8cad,emissive:0x193f52,emissiveIntensity:.32,metalness:.35,roughness:.36}),
      white:new THREE.MeshStandardMaterial({name:'Bridge / pale enamel uprights',color:0xcdd9d6,emissive:0x576664,emissiveIntensity:.14,metalness:.32,roughness:.48}),
      marker:new THREE.MeshBasicMaterial({name:'Bridge / amber marker inserts',color:0xf6c28b})
    };
    const parts=new Map(Object.keys(colors).map(k=>[k,[]]));
    const yAxis=new THREE.Vector3(0,1,0);
    function beam(material,a,b,width,depth=width) {
      const v=b.clone().sub(a), span=v.length();
      if (span<.001) return;
      const middle=a.clone().lerp(b,.5);
      const geo=new THREE.BoxGeometry(width,span,depth);
      geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(yAxis,v.divideScalar(span)));
      parts.get(material).push(geo.translate(middle.x,middle.y,middle.z));
    }

    function section(p,offset,height) {
      const x=p.x+p.nx*offset,z=p.z+p.nz*offset;
      // The support slab must follow the same grade as the pavement edges,
      // especially for the wide side streets meeting the sloped approach.
      return new THREE.Vector3(x,elevation(x,z)+height,z);
    }

    function slab(path,inner,outer,top,bottom,material) {
      const positions=[],indices=[];
      for(let i=0;i<path.length;i++){
        const p=path[i];
        const a=section(p,inner,top),b=section(p,outer,top);
        const c=a.clone(),d=b.clone();
        c.y=typeof bottom==='function'?bottom(p):c.y+bottom-top;
        d.y=typeof bottom==='function'?bottom(p):d.y+bottom-top;
        positions.push(...a.toArray(),...b.toArray(),...c.toArray(),...d.toArray());
        if(!i) continue;
        const k=i*4;
        indices.push(k-4,k,k-3, k-3,k,k+1, k-2,k-1,k+2, k-1,k+3,k+2,
          k-4,k-2,k,k-2,k+2,k, k-3,k+1,k-1,k-1,k+1,k+3);
      }
      const k=(path.length-1)*4;
      indices.push(0,1,2,1,3,2,k,k+2,k+1,k+1,k+2,k+3);
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geometry.setIndex(indices);
      const flat=geometry.toNonIndexed();
      flat.computeVertexNormals();
      parts.get(material).push(flat);
      geometry.dispose();
    }

    for (const path of paths) {
      // Separate girders expose the strip of canal between the parallel spans.
      slab(path,-INNER_EDGE,OUTER_EDGE,-.075,-.85,'girder');
      slab(path,3.52,OUTER_EDGE,.105,-.08,'slab');
      slab(path,-INNER_EDGE,-3.53,.075,-.08,'slab');
      for(const [offset,base,top] of [[-INNER_EDGE+.15,.075,RAIL_HEIGHT.inner],[OUTER_EDGE-.15,.105,RAIL_HEIGHT.outer]]) {
        const railCenterHeight=base+top-HANDRAIL_WIDTH/2;
        let lastPost=null;
        for(let i=0;i<path.length;i++) {
          const p=path[i], edge=i===0||i===path.length-1;
          const bottom=section(p,offset,base);
          if(edge || !lastPost || bottom.distanceTo(lastPost)>2.8) {
            const cap=section(p,offset,railCenterHeight);
            beam('white',bottom,cap,edge ? .22 : .073,edge ? .22 : .085);
            if(edge || i%5===0) beam('marker',section(p,offset,base+top-.21),section(p,offset,base+top-.16),edge ? .231 : .085);
            lastPost=bottom;
          }
          if(!i) continue;
          const prev=path[i-1];
          for(const h of [.30,.59,1]){
            const material=h===1?'rail':'white';
            const level=h===1?railCenterHeight:base+top*h;
            beam(material,section(prev,offset,level),section(p,offset,level),h===1 ? HANDRAIL_WIDTH : .039);
          }
        }
      }
    }
    // Fill the graded approaches back to the flat banks. Their existing wet
    // asphalt and pavement stay on top, including at cross-street junctions.
    for(const road of mapData.roads){
      if(WAY_IDS.includes(road.id)) continue;
      const raised=gradeRoad(road);
      if(raised===road) continue;
      const p=raised.points.map(readPoint);
      const path=p.map((point,i)=>{
        const a=p[Math.max(0,i-1)],b=p[Math.min(p.length-1,i+1)],len=Math.hypot(b.x-a.x,b.z-a.z)||1;
        return {...point,nx:(b.z-a.z)/len,nz:(a.x-b.x)/len};
      });
      const first=path.findIndex(s=>s.y>.08), last=path.findLastIndex(s=>s.y>.08);
      if(first===-1) continue;
      const half=road.width*.66;
      slab(path.slice(Math.max(0,first-1),last+2),-half,half,-.085,()=>-.20,'slab');
    }
    // Five static draw calls for both spans, including railings and approaches.
    for(const [key,geometries] of parts){
      if(!geometries.length) continue;
      const plain=geometries.map(g=>{
        const geom=g.index?g.toNonIndexed():g;
        geom.deleteAttribute('uv');
        if(geom!==g)g.dispose();
        return geom;
      });
      const object=new THREE.Mesh(mergeGeometries(plain),colors[key]);
      object.name=`International Bridge / ${key}`;
      object.geometry.computeBoundingSphere();
      object.receiveShadow=true;
      group.add(object);
      plain.forEach(g=>g.dispose());
    }
    return group;
  }

  const bridge={elevation,applyToLayout,gradeRoad,createScenery,stations,
    diagnostics:{wayIds:[...WAY_IDS],carriageways:paths.length,deckWidthMeters:INNER_EDGE+OUTER_EDGE,
      deckHeightMeters:DECK_HEIGHT,railHeightMeters:RAIL_HEIGHT,stations,gradeSource:'Illustrative harbor crossing profile'}};
  return bridge;
}
