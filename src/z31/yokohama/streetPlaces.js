// Art-directed tenants and furniture. These are decorative uses of the mapped
// walls and pavements, not a POI inventory. Wall anchors were sampled from the
// street-facing mesh intersections at y = 1.7 m and checked at canopy height.
// Each entry gives the nearest centre-line station (m), PLATEAU ID prefix or
// OSM way ID, design, frontage (m), wall centre (x,z), and outward yaw (rad).
export const frontages=[
  [162,'1532c5ce','cafe',14,-536.19,-74.34,2.15018],
  [235,'bbbc845d','market',13,-578.56,-133.71,2.15287],
  [252,'bbbc845d','books',11,-588.18,-148.33,2.15287],
  [275,'11ca1dd4','bar',12,-601.05,-166.81,2.14932],
  [353,'337d740f','plaza',21,-604.55,-259.68,-0.99386],
  [509,'337d740f','plaza',18,-583.58,-328.96,-2.55962],
  [731,'c655dfbb','records',15,-420.44,-485.59,0.58156],
  [755,'c655dfbb','books',15,-401.65,-497.98,0.58385],
  [748,'0c5b255f','diner',18,-384.65,-463.2,-2.55359],
  [834,'bfee0bd7','cafe',15,-335.81,-543.43,0.57627],
  [867,'bfee0bd7','market',14,-308.56,-561.14,0.57627],
  [941,'e2d689f9','bar',11,-245.25,-601.37,0.57961],
  [972,'e2d689f9','diner',14,-220.15,-617.8,0.57961],
  [982,'b7632717','cafe',15,-190.54,-591.21,-2.55619],
  [1207,'c093e09a','center',22,-50.81,-514.61,-0.99968],
  [1412.5,'1163fba4','bath',12,77.67,-360.6,-0.59119],
  [1570,'9af0d645','diner',15,205.08,-270.6,-0.59233],
  [1614,'6d824575','cafe',16,241.84,-244.64,-0.59204],
  [2567,86597257,'books',12,341.11,355.94,2.6111],
  [2662,'89c30d4b','records',12,270.17,289.14,-0.52678],
  [2678,'89c30d4b','bar',11,255.04,280.34,-0.52678],
  [2665,86605050,'diner',12,257.79,305.28,2.61032],
  [2702.5,'09e5f23b','noodles',10,224.58,287.77,2.6106],
  [2717,'95366d6c','market',14,222.11,262.36,-0.52795],
  [2733,'95366d6c','books',12,207.02,253.55,-0.52795],
  [2750,'95366d6c','cafe',10,194.01,245.97,-0.52795],
  [2725,'09e5f23b','bar',10,205.4,276,2.61103],
  [2770,86605035,'records',8,167.14,252.29,2.59152],
  [2790,'0612e54d','noodles',14,159.17,226.36,-0.5514],
  [2797.5,88530164,'diner',8,143.57,238.13,2.59967],
  [2870,351129317,'cafe',8,97.52,221.68,-2.12017],
  [2941,'36aceda9','records',15,32.88,266.42,1.01537],
  [2960,88530082,'bar',8,51.02,298.74,-2.1454],
  [3018,86578070,'market',16,-12.68,318.19,2.85246],
  [3185,'5c3c58e3','cafe',13,-159.25,239.43,2.59594],
];

// Centre-line stations on broad, level stretches of pavement. Positive means
// right of the carriageway. Leave the strip beside the kerb clear for walkers.
const furniture={
  drinks:[-20,-180,-497.5,-730,-990,-1130,-1545,1705,-1940,2485,-2622.5,-2730,-2860,-3025,-3155],
  seats:[-57.5,-150,-215,-302.5,-385,-595,-845,1085,-1480,1635,-1755,-2122.5,2315,-3315],
  directory:[-105,-257.5,-457.5,-685,-920,-1027.5,-1630,1865,-2025,-2195,-2425,2565,2670,2802.5,-3097.5],
};

export function streetPlaces(layout,model){
  const places=[];
  // If the 3D layer is absent, keep only the surviving OSM storefronts.
  const buildingIds=new Set(model.buildings.map(b=>b.id.slice(5,13)));
  for(const [station,id,design,width,x,z,yaw] of frontages){
    if(typeof id==='string'?!buildingIds.has(id):model.replaced.has(id))continue;
    places.push({station,id,design,width,x,z,yaw});
  }
  for(const [design,stations] of Object.entries(furniture)){
    for(const s of stations){
      const station=Math.abs(s),p=layout.centerlineSamples[Math.round(station/2.5)];
      if(p?.distance!==station)continue;
      const side=Math.sign(s),offset=(p.width/2+2.92)*side;
      const x=p.x+Math.cos(p.heading)*offset,z=p.z-Math.sin(p.heading)*offset;
      // Turn the machines slightly towards approaching drivers.
      const yaw=p.heading-side*(Math.PI/2-(design==='drinks'?.23:0));
      places.push({station,design,x,z,yaw});
    }
  }
  return places;
}
