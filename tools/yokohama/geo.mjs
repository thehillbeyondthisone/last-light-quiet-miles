export const origin={lat:35.4525,lon:139.637};
const radians=Math.PI/180,earthRadius=6378137;
export const project=({lat,lon})=>[(lon-origin.lon)*radians*earthRadius*Math.cos(origin.lat*radians),-(lat-origin.lat)*radians*earthRadius];
export const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export const roadClasses=new Set(['trunk','primary','secondary','tertiary','trunk_link','primary_link','secondary_link','tertiary_link','residential','unclassified']);
export function isDrivable(way){
  const tags=way.tags||{};
  return way.type==='way'&&roadClasses.has(tags.highway)&&tags.tunnel!=='yes'&&tags.motorroad!=='yes'&&
    !['private','no'].includes(tags.access)&&!['no','private'].includes(tags.motor_vehicle)&&!['no','private'].includes(tags.motorcar)&&!['no','private'].includes(tags.vehicle);
}
export function roadGraph(elements){
  const ways=elements.filter(isDrivable),nodes=new Map(),graph=new Map();
  for(const way of ways)for(let i=0;i<way.nodes.length;i++)nodes.set(way.nodes[i],way.geometry[i]);
  function edge(from,to,way,direction){
    if(!graph.has(from))graph.set(from,[]);
    graph.get(from).push({from,to,way,direction,length:distance(project(nodes.get(from)),project(nodes.get(to)))});
  }
  for(const way of ways)for(let i=1;i<way.nodes.length;i++){
    const a=way.nodes[i-1],b=way.nodes[i];
    if(way.tags.oneway!=='-1')edge(a,b,way,1);
    if(!['yes','1','true'].includes(way.tags.oneway)&&!(way.tags.junction==='roundabout'&&way.tags.oneway!=='no'))edge(b,a,way,-1);
  }
  function nearest(lat,lon){
    const p=project({lat,lon});let best,minimum=Infinity;
    for(const [id,coordinate]of nodes){const d=distance(p,project(coordinate));if(d<minimum){minimum=d;best=id;}}
    return best;
  }
  function shortest(from,to){
    const distances=new Map([[from,0]]),todo=new Set([from]),previous=new Map();
    while(todo.size){
      const current=[...todo].sort((a,b)=>distances.get(a)-distances.get(b)||a-b)[0];
      todo.delete(current);if(current===to)break;
      for(const edge of graph.get(current)||[]){
        const next=distances.get(current)+edge.length;
        if(next<(distances.get(edge.to)??Infinity)){
          distances.set(edge.to,next);previous.set(edge.to,edge);todo.add(edge.to);
        }
      }
    }
    if(!distances.has(to))throw new Error(`No directed drivable path from OSM node ${from} to ${to}.`);
    const edges=[];let current=to;
    while(current!==from){const edge=previous.get(current);edges.unshift(edge);current=edge.from;}
    return edges;
  }
  return {ways,nodes,graph,nearest,shortest};
}
