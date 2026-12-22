import {BufferAttribute} from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Parts are temporary, transformed geometries belonging to a single material.
// Keep authored vertex sharing when it saves buffer space. Rounded trim and
// cut panels can be unindexed even when other pieces in the batch use indices.
export function mergeCockpitGeometries(parts){
  let vertices=0,corners=0;
  for(const geometry of parts){
    const count=geometry.attributes.position.count;
    vertices+=count;
    corners+=geometry.index?.count??count;
  }
  const stride=Object.values(parts[0].attributes).reduce((bytes,attribute)=>
    bytes+attribute.itemSize*attribute.array.BYTES_PER_ELEMENT,0);
  const IndexArray=vertices>65535?Uint32Array:Uint16Array;
  const indexed=(corners-vertices)*stride>corners*IndexArray.BYTES_PER_ELEMENT;

  for(let i=0;i<parts.length;i++){
    const part=parts[i];
    if(indexed&&!part.index){
      const indices=new IndexArray(part.attributes.position.count);
      for(let vertex=0;vertex<indices.length;vertex++)indices[vertex]=vertex;
      part.setIndex(new BufferAttribute(indices,1));
    }else if(!indexed&&part.index){
      parts[i]=part.toNonIndexed();
      part.dispose();
    }
  }
  return mergeGeometries(parts,false);
}
