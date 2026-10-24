import * as THREE from 'three/webgpu';
import {float,frontFacing,positionWorld,vec4} from 'three/tsl';
// One-time drivable-area map of the original city, built with the project's collision-height
// idea (orthographic passes that write positionWorld) instead of per-frame raycasts:
// - "down" + four ~40° oblique views, clipped at `clearance` above the road so signs, wires and
//   awnings are ignored. Every texel stores its true world hit, so oblique views place vertical
//   walls in the right cell; any hit between `obstacle` and `clearance` blocks that cell.
// - "up": looking up from 1 m above the road, double-sided. A low back face overhead means we are
//   inside a closed shell such as a kiosk (blocked); a front face is an awning underside (free).
// - "top": roof heights; buildings (>18 m, with area) bound the street corridor.
// The city GLB has no street surface (the separate ground plane is the road), so the drivable
// area is the region reachable from the start without crossing a blocked cell.
// Coordinates are scene space with the city frame at its starting pose (the car's route space).
export async function createDriveMap({renderer,scene,root,center=new THREE.Vector3(),start=new THREE.Vector3(),size=360,resolution=1024,clearance=2.2,obstacle=.35,tilt=.7,seal=1,buildingHeight=18,maxHalfWidth=30,minWidth=3,openEnd=8,insideMaxHeight=clearance,debug=false}){
  const half=size/2,cell=size/resolution,output=vec4(positionWorld,frontFacing.select(float(1),float(.5)));
  const clipped=new THREE.MeshBasicNodeMaterial({side:THREE.DoubleSide}),open=new THREE.MeshBasicNodeMaterial({side:THREE.DoubleSide});
  clipped.outputNode=open.outputNode=output;
  // scene.overrideMaterial inherits each mesh's `transparent` flag, which turns on alpha blending
  // for glass, wires and neon. Blending scales the stored position by alpha (0.5 on back faces),
  // planting phantom obstacles halfway to the origin. Positions must be written exactly.
  clipped.blending=open.blending=THREE.NoBlending;
  const clipPlane=new THREE.Plane(new THREE.Vector3(0,-1,0),0);clipped.clippingPlanes=[clipPlane];
  const target=new THREE.RenderTarget(resolution,resolution,{type:THREE.FloatType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,generateMipmaps:false});
  const camera=new THREE.OrthographicCamera(-half,half,half,-half,.01,1200);
  async function capture(material,place){
    place(camera);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
    const hidden=scene.children.filter(o=>o!==root&&o.visible);hidden.forEach(o=>o.visible=false);
    const prev={target:renderer.getRenderTarget(),mrt:renderer.getMRT?.()??null,override:scene.overrideMaterial,xr:renderer.xr.enabled,fog:scene.fog,background:scene.background,clear:renderer.getClearColor(new THREE.Color()),alpha:renderer.getClearAlpha()};
    try{
      renderer.xr.enabled=false;scene.fog=null;scene.background=null;scene.overrideMaterial=material;renderer.setMRT?.(null);
      renderer.setRenderTarget(target);renderer.setClearColor(0x000000,0);renderer.clear();renderer.render(scene,camera);
    }finally{
      renderer.setRenderTarget(prev.target);renderer.setMRT?.(prev.mrt);renderer.setClearColor(prev.clear,prev.alpha);
      scene.overrideMaterial=prev.override;scene.fog=prev.fog;scene.background=prev.background;renderer.xr.enabled=prev.xr;hidden.forEach(o=>o.visible=true);
    }
    return await renderer.readRenderTargetPixelsAsync(target,0,0,resolution,resolution);
  }
  const toCell=(x,z)=>{const i=Math.floor((x-center.x+half)/cell),j=Math.floor((z-center.z+half)/cell);return i<0||j<0||i>=resolution||j>=resolution?-1:j*resolution+i;};
  root.updateMatrixWorld(true);
  const roadY=start.y,views=[[0,-1,0],[Math.sin(tilt),-Math.cos(tilt),0],[-Math.sin(tilt),-Math.cos(tilt),0],[0,-Math.cos(tilt),Math.sin(tilt)],[0,-Math.cos(tilt),-Math.sin(tilt)]];
  clipPlane.constant=roadY+clearance;
  // 1 = open, 2 = obstacle, 3 = inside a shell, 4 = drivable (reachable), 5 = open ground
  // outside the alley corridor. The map covers exactly the ground plane, so every cell starts open.
  const grid=new Uint8Array(resolution*resolution).fill(1);
  for(const [dx,dy,dz] of views){
    const hits=await capture(clipped,c=>{const d=new THREE.Vector3(dx,dy,dz);c.up.set(0,0,-1);if(Math.abs(dy)<.999)c.up.set(0,1,0);c.position.set(center.x,roadY,center.z).addScaledVector(d,-500);c.lookAt(center.x,roadY,center.z);c.far=1200;});
    for(let p=0;p<hits.length;p+=4){if(!hits[p+3])continue;const y=hits[p+1]-roadY;if(y<=obstacle||y>clearance+.01)continue;const c=toCell(hits[p],hits[p+2]);if(c>=0&&grid[c])grid[c]=2;}
  }
  const up=await capture(open,c=>{c.up.set(0,0,-1);c.position.set(center.x,roadY+1,center.z);c.lookAt(center.x,roadY+10,center.z);c.far=400;});
  // Overhead clearance per cell: the first surface above, if it faces down (awning, walkway).
  const clearanceAbove=new Float32Array(resolution*resolution).fill(Infinity);
  const insideHeight=debug?new Float32Array(resolution*resolution).fill(Infinity):null;
  // Back faces on single-sided decks and sign tops do not imply an enclosed shell.
  // Apply the same vehicle clearance as the obstacle passes: the old 4.5 m cutoff
  // made signs 2.3–3.4 m above the road act like invisible walls. Closed kiosk
  // walls still block the clipped passes and their interiors stay outside the flood fill.
  for(let p=0;p<up.length;p+=4){if(!up[p+3])continue;const c=toCell(up[p],up[p+2]);if(c<0)continue;const h=up[p+1]-roadY;if(up[p+3]===.5){if(grid[c]===1&&h<insideMaxHeight){grid[c]=3;if(insideHeight)insideHeight[c]=h;}}else clearanceAbove[c]=Math.min(clearanceAbove[c],h);}
  // Roof heights from straight above. The street-facing building rows are tall facade blocks
  // (roofs >20 m, often with no street-level geometry), while the curved walkway over the street
  // tops out at 10-20 m with ~8 m clearance, so roof height alone separates walls from bridges.
  const top=await capture(open,c=>{c.up.set(0,0,-1);c.position.set(center.x,roadY+600,center.z);c.lookAt(center.x,roadY,center.z);c.far=1200;});
  const building=new Uint8Array(resolution*resolution),roof=new Float32Array(resolution*resolution).fill(-Infinity);
  const tall=new Uint8Array(resolution*resolution);
  for(let p=0;p<top.length;p+=4){if(!top[p+3])continue;const c=toCell(top[p],top[p+2]);if(c<0)continue;roof[c]=Math.max(roof[c],top[p+1]-roadY);if(top[p+1]-roadY>buildingHeight)tall[c]=1;}
  // Overhead cables between the towers are tall but one cell wide; buildings have area.
  for(let j=1;j<resolution-1;j++)for(let i=1;i<resolution-1;i++){const c=j*resolution+i;if(!tall[c])continue;let k=0;for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++)k+=tall[c+dj*resolution+di];if(k>=6)building[c]=1;}
  // Corridor: walk the alley row by row (rows of constant z, the alley runs roughly along -Z)
  // from the start in both directions, bounded by the nearest building on each side.
  const corridor=new Int16Array(resolution*2).fill(-1),maxSide=Math.round(maxHalfWidth/cell);
  const isBuilding=(i,j)=>{for(let k=-1;k<=1;k++){const ii=i+k;if(ii>=0&&ii<resolution&&building[j*resolution+ii])return true;}return false;};
  const corridorEnds=[],worldX=i=>center.x-half+(i+.5)*cell,worldZ=j=>center.z-half+(j+.5)*cell;
  for(const step of [-1,1]){
    let ci=Math.floor((start.x-center.x+half)/cell),j=Math.floor((start.z-center.z+half)/cell),lastL=ci-maxSide,lastR=ci+maxSide,openRows=0,reason='map edge';
    for(let k=0;j>=0&&j<resolution;k++,j+=step){
      if(isBuilding(ci,j)){reason='building ahead';break;}
      let L=ci,R=ci;while(L>0&&ci-L<maxSide&&!isBuilding(L-1,j))L--;while(R<resolution-1&&R-ci<maxSide&&!isBuilding(R+1,j))R++;
      // An open side (gap between buildings, or low structures only) keeps the previous width
      // against the wall that is visible, so bends follow it; with no wall on either side for
      // a while the street has left the set.
      const openL=ci-L>=maxSide,openR=R-ci>=maxSide,width=lastR-lastL;openRows=openL&&openR?openRows+1:0;if(openRows*cell>openEnd){reason='left the set';break;}
      if(openL&&openR){L=Math.max(L,lastL);R=Math.min(R,lastR);}
      else if(openR)R=Math.min(R,L+width);
      else if(openL)L=Math.max(L,R-width);
      if(R-L<minWidth/cell){reason='too narrow';break;}
      corridor[j*2]=L;corridor[j*2+1]=R;lastL=L;lastR=R;ci=Math.round(ci+((L+R)/2-ci)*.3);
    }
    corridorEnds.push({direction:step<0?'forward':'back',reason,x:+worldX(ci).toFixed(1),z:+worldZ(j).toFixed(1)});
  }
  for(let j=0;j<resolution;j++)for(let i=0;i<resolution;i++){const c=j*resolution+i;if(grid[c]===1&&!(corridor[j*2]>=0&&i>=corridor[j*2]&&i<=corridor[j*2+1]))grid[c]=5;}
  // Walls come out one cell thin with doorway and texel gaps. Close them: dilate blocked cells by
  // `seal` for the flood fill only, then grow the reached region back by the same radius so the
  // car may still pass close to walls without leaking through narrow gaps.
  const r=Math.max(1,Math.round(seal/cell)),n=resolution,blocked=new Uint8Array(n*n);
  for(let c=0;c<n*n;c++)if(grid[c]!==1)blocked[c]=1;
  const dilate=(src,radius)=>{const tmp=new Uint8Array(n*n),out=new Uint8Array(n*n);
    for(let j=0;j<n;j++){let run=-1e9;for(let i=0;i<n;i++){if(src[j*n+i])run=i;if(i-run<=radius)tmp[j*n+i]=1;}run=1e9;for(let i=n-1;i>=0;i--){if(src[j*n+i])run=i;if(run-i<=radius)tmp[j*n+i]=1;}}
    for(let i=0;i<n;i++){let run=-1e9;for(let j=0;j<n;j++){if(tmp[j*n+i])run=j;if(j-run<=radius)out[j*n+i]=1;}run=1e9;for(let j=n-1;j>=0;j--){if(tmp[j*n+i])run=j;if(run-j<=radius)out[j*n+i]=1;}}
    return out;};
  const sealed=dilate(blocked,r),region=new Uint8Array(n*n),seed=toCell(start.x,start.z),stack=seed>=0&&!sealed[seed]?[seed]:[];
  while(stack.length){const c=stack.pop();if(region[c]||sealed[c])continue;region[c]=1;const i=c%n;
    if(i>0)stack.push(c-1);if(i<n-1)stack.push(c+1);if(c>=n)stack.push(c-n);if(c<n*(n-1))stack.push(c+n);}
  const grown=dilate(region,r);let reachable=0;
  for(let c=0;c<n*n;c++)if(grown[c]&&grid[c]===1){grid[c]=4;reachable++;}
  target.dispose();clipped.dispose();open.dispose();
  const drivable=c=>c>=0&&grid[c]===4;
  return {
    roadY,cell,size,resolution,center:center.clone(),reachable,corridorEnds,
    isDrivable:(x,z)=>drivable(toCell(x,z)),
    // Footprint test in route space; heading 0 faces -Z.
    footprintFree(x,z,heading,{front=2.6,rear=1.9,halfWidth=.85}={}){
      const s=Math.sin(heading),c=Math.cos(heading);
      for(const [lx,lz] of [[-halfWidth,-front],[halfWidth,-front],[0,-front],[-halfWidth,rear],[halfWidth,rear],[-halfWidth,0],[halfWidth,0],[-halfWidth,-front/2],[halfWidth,-front/2]]){
        if(!drivable(toCell(x+lx*c+lz*s,z-lx*s+lz*c)))return false;
      }
      return true;
    },
    layers:debug?{building,clearanceAbove,insideHeight,corridor,roof}:null,
    counts:()=>{const n=[0,0,0,0,0,0];for(const v of grid)n[v]++;return {offGround:n[0],openUnreachable:n[1],obstacle:n[2],inside:n[3],drivable:n[4],outsideCorridor:n[5]};},
    grid
  };
}
