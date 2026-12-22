import {distance} from './geo.mjs';

export const rounded=p=>p.map(value=>Math.round(value*10)/10);
export const same=(a,b)=>distance(a,b)<0.01;
export function clean(points){return points.map(rounded).filter((p,i,a)=>i===0||!same(p,a[i-1]));}
export function area(points){return points.reduce((value,p,i)=>{const q=points[(i+1)%points.length];return value+p[0]*q[1]-q[0]*p[1];},0)/2;}
export function contains(points,p){
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const a=points[i],b=points[j];
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
export function clipSegment(a,b,box){
  const dx=b[0]-a[0],dz=b[1]-a[1];let lo=0,hi=1;
  for(const [p,q]of [[-dx,a[0]-box.minX],[dx,box.maxX-a[0]],[-dz,a[1]-box.minZ],[dz,box.maxZ-a[1]]]){
    if(p===0){if(q<0)return null;continue;}
    const r=q/p;if(p<0)lo=Math.max(lo,r);else hi=Math.min(hi,r);if(lo>hi)return null;
  }
  return [[a[0]+lo*dx,a[1]+lo*dz],[a[0]+hi*dx,a[1]+hi*dz]];
}
export function clipLine(points,box){
  const result=[];let current=[];
  for(let i=1;i<points.length;i++){
    const segment=clipSegment(points[i-1],points[i],box);
    if(!segment){if(current.length>1)result.push(clean(current));current=[];continue;}
    if(current.length&&!same(current.at(-1),segment[0])){result.push(clean(current));current=[];}
    if(!current.length)current.push(segment[0]);current.push(segment[1]);
  }
  if(current.length>1)result.push(clean(current));
  return result.filter(points=>points.length>1);
}
export function clipPolygon(points,box){
  let result=points.slice();if(result.length&&same(result[0],result.at(-1)))result.pop();
  for(const [axis,value,greater]of [[0,box.minX,true],[0,box.maxX,false],[1,box.minZ,true],[1,box.maxZ,false]]){
    const input=result;result=[];
    const inside=p=>greater?p[axis]>=value:p[axis]<=value;
    for(let i=0;i<input.length;i++){
      const a=input[i],b=input[(i+1)%input.length],ai=inside(a),bi=inside(b);
      if(ai)result.push(a);
      if(ai!==bi){const t=(value-a[axis])/(b[axis]-a[axis]);result.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}
    }
  }
  result=clean(result);if(result.length>2&&!same(result[0],result.at(-1)))result.push(result[0]);return result;
}

// OSM coast ways are oriented land-left in geographic coordinates. With z south,
// their land rings have negative signed area. Close open clips along the box in
// that same direction, connecting to the next real shoreline start on its border.
export function coastLand(lines,box){
  const remaining=lines.map(points=>points.slice()),joined=[];
  while(remaining.length){
    const points=remaining.shift();let next;
    while(!same(points[0],points.at(-1))&&(next=remaining.findIndex(p=>same(points.at(-1),p[0])))!==-1)points.push(...remaining.splice(next,1)[0].slice(1));
    joined.push(points);
  }
  const closed=joined.filter(p=>same(p[0],p.at(-1))),open=joined.filter(p=>!same(p[0],p.at(-1)));
  const w=box.maxX-box.minX,h=box.maxZ-box.minZ,perimeter=2*(w+h);
  const position=p=>{
    if(Math.abs(p[0]-box.minX)<0.11)return p[1]-box.minZ;
    if(Math.abs(p[1]-box.maxZ)<0.11)return h+p[0]-box.minX;
    if(Math.abs(p[0]-box.maxX)<0.11)return h+w+box.maxZ-p[1];
    if(Math.abs(p[1]-box.minZ)<0.11)return 2*h+w+box.maxX-p[0];
    throw new Error(`Unclosed coastline inside map bounds at ${p}.`);
  };
  const corners=[{t:0,p:[box.minX,box.minZ]},{t:h,p:[box.minX,box.maxZ]},{t:h+w,p:[box.maxX,box.maxZ]},{t:2*h+w,p:[box.maxX,box.minZ]}];
  const starts=open.map(p=>position(p[0]));
  const next=open.map(p=>{
    const end=position(p.at(-1));
    return starts.map((start,index)=>({index,distance:(start-end+perimeter)%perimeter})).sort((a,b)=>a.distance-b.distance||a.index-b.index)[0].index;
  });
  const visited=new Set();
  for(let i=0;i<open.length;i++){
    if(visited.has(i))continue;
    const points=[];let index=i;
    do{
      if(visited.has(index))throw new Error('Coastline boundary closure is ambiguous.');
      visited.add(index);points.push(...open[index]);
      const end=position(open[index].at(-1)),target=starts[next[index]],span=(target-end+perimeter)%perimeter;
      points.push(...corners.map(c=>({...c,distance:(c.t-end+perimeter)%perimeter})).filter(c=>c.distance>0.01&&c.distance<span-.01).sort((a,b)=>a.distance-b.distance).map(c=>c.p));
      index=next[index];
    }while(index!==i);
    points.push(points[0]);closed.push(clean(points));
  }
  return closed.filter(points=>Math.abs(area(points))>10);
}
