// Shared placement and collision plan for the exported metre-scale Blender kit.
// Blender (X,Y,Z) -> glTF (X,Z,-Y), then each block's route-space transform.
export const EAST_PORT_STREET = {left:-4.85,right:5.85,back:12,front:-158};
export const EAST_PORT_BLOCKS = Array.from({length:3},(_,i)=>[
  {id:`west-${i}`,x:-5,z:-32-i*42,yaw:Math.PI/2},
  {id:`east-${i}`,x:6,z:-44-i*42,yaw:-Math.PI/2},
]).flat();

export function eastPortPosition([x,y,z],block){
  const c=Math.cos(block.yaw),s=Math.sin(block.yaw);
  return {x:c*x-s*y+block.x,y:z,z:-s*x-c*y+block.z};
}

export function eastPortBounds(bounds,block){
  const points=[];
  for(const x of [bounds.min[0],bounds.max[0]])for(const y of [bounds.min[1],bounds.max[1]])points.push(eastPortPosition([x,y,0],block));
  return {left:Math.min(...points.map(p=>p.x)),right:Math.max(...points.map(p=>p.x)),front:Math.min(...points.map(p=>p.z)),back:Math.max(...points.map(p=>p.z))};
}

export function createEastPortDriveMap(metadata,{includeAlleys=true}={}){
  const resolution=512,size=256,cell=size/resolution,center={x:0,z:-72},half=size/2;
  const alleys=EAST_PORT_BLOCKS.map(block=>eastPortBounds({min:[2.85,.0,0],max:[7.65,25,0]},block));
  const areas=includeAlleys?[EAST_PORT_STREET,...alleys]:[EAST_PORT_STREET];
  const obstacles=EAST_PORT_BLOCKS.flatMap(block=>metadata.colliders.map(box=>eastPortBounds(box,block)));
  const grid=new Uint8Array(resolution*resolution).fill(5);
  const toCell=(x,z)=>{
    const i=Math.floor((x-center.x+half)/cell),j=Math.floor((z-center.z+half)/cell);
    return i<0||j<0||i>=resolution||j>=resolution?-1:j*resolution+i;
  };
  let reachable=0;
  for(let j=0;j<resolution;j++)for(let i=0;i<resolution;i++){
    const x=center.x-half+(i+.5)*cell,z=center.z-half+(j+.5)*cell;
    if(areas.some(a=>x>=a.left&&x<=a.right&&z>=a.front&&z<=a.back)){grid[j*resolution+i]=4;reachable++;}
  }
  // Rasterize authored low obstacles once. There are no GPU readbacks or mesh
  // raycasts in the driving loop; the footprint uses this same route-space grid.
  for(const a of obstacles){
    const i0=Math.max(0,Math.floor((a.left-center.x+half)/cell)),i1=Math.min(resolution-1,Math.floor((a.right-center.x+half)/cell));
    const j0=Math.max(0,Math.floor((a.front-center.z+half)/cell)),j1=Math.min(resolution-1,Math.floor((a.back-center.z+half)/cell));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const k=j*resolution+i;if(grid[k]===4){grid[k]=2;reachable--;}
    }
  }
  const isDrivable=(x,z)=>{const c=toCell(x,z);return c>=0&&grid[c]===4;};
  return {resolution,size,cell,center,grid,roadY:0,reachable,alleys,
    corridorEnds:[{direction:'forward',reason:'end of East Port block',x:.5,z:EAST_PORT_STREET.front},{direction:'back',reason:'entry',x:.5,z:EAST_PORT_STREET.back}],
    isDrivable,
    footprintFree(x,z,heading,{front=2.6,rear=1.9,halfWidth=.85}={}){
      const s=Math.sin(heading),c=Math.cos(heading);
      return [[-halfWidth,-front],[halfWidth,-front],[0,-front],[-halfWidth,rear],[halfWidth,rear],[-halfWidth,0],[halfWidth,0],[-halfWidth,-front/2],[halfWidth,-front/2]]
        .every(([lx,lz])=>isDrivable(x+lx*c+lz*s,z-lx*s+lz*c));
    },
    counts(){let obstacle=0;for(const c of grid)if(c===2)obstacle++;return {drivable:reachable,obstacle};},
  };
}
