// A held prop sits centimeters from the camera. Let dashboard/tray controls behind it
// receive the click; use the prop itself only when no cabin control is under the pointer.
export function selectCockpitHit(hits){
  const visible=hits.filter(({object})=>{
    for(let node=object;node;node=node.parent)if(!node.visible)return false;
    return true;
  });
  return visible.find(({object})=>!object.userData.heldGloveboxItem&&object.userData.action!=='gb.tray')
    ||visible.find(({object})=>object.userData.heldGloveboxItem)
    ||visible[0];
}
