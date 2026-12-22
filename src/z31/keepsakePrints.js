// Two-dimensional printing for the Blender-authored night kit. Every date,
// place and song comes from the actual wallet or drive memory snapshot.
const PAPER='#e9dfc8',INK='#242d2d',BLUE='#2b5260',RUST='#a54b35',GOLD='#c0a26d';
const clean=(value,max=180)=>String(value??'').slice(0,max);
const stamp=value=>{
  if(!value||!Number.isFinite(Date.parse(value)))return'';
  return new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',month:'short',day:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));
};
function words(c,text,x,y,width,lineHeight,maxLines=8){
  let lines=0;
  for(const paragraph of clean(text,1000).split('\n')){
    let line='';
    for(const word of paragraph.split(' ')){
      const next=line?line+' '+word:word;
      if(line&&c.measureText(next).width>width){c.fillText(line,x,y,width);y+=lineHeight;line=word;if(++lines>=maxLines)return y;}
      else line=next;
    }
    c.fillText(line,x,y,width);y+=lineHeight;if(++lines>=maxLines)return y;
  }
  return y;
}
// Draw in explicit nominal print units, then restore the context. The factory
// can halve real canvas dimensions on mobile/Quest without losing layout.
function sheet(record,width,height,fill=PAPER){const {ctx:c,canvas}=record;c.save();c.scale(canvas.width/width,canvas.height/height);c.clearRect(0,0,width,height);c.fillStyle=fill;c.fillRect(0,0,width,height);c.textAlign='left';c.textBaseline='alphabetic';return c;}
function finish(record){record.ctx.restore();record.texture.needsUpdate=true;}
function footer(c,w,h,index,count){
  c.strokeStyle='#827e6d';c.lineWidth=2;c.beginPath();c.moveTo(w*.07,h*.91);c.lineTo(w*.93,h*.91);c.stroke();
  c.fillStyle=INK;c.font=`${Math.round(w*.035)}px monospace`;c.textAlign='center';c.fillText('‹',w*.17,h*.964);c.fillText(`${count?index+1:0} / ${count}`,w/2,h*.964);c.fillText('›',w*.83,h*.964);c.textAlign='left';
}
function label(c,text,x,y,w,size=28){c.fillStyle=BLUE;c.font=`${size}px monospace`;c.fillText(clean(text).toUpperCase(),x,y,w);}
export function printNightKeepsakes(textures,{wallet=[],walletIndex=0,selectedId=null,receipt=null,receiptIndex=0,receiptCount=0,postcard=null,postcardIndex=0,postcardCount=0}={},parts=new Set(['wallet','receipt','postcard'])){
  const current=wallet[walletIndex]||null;
  if(parts.has('wallet')){
    const c=sheet(textures.walletCover,1024,640,'#292521'),w=1024,h=640;
    c.strokeStyle=GOLD;c.lineWidth=3;c.strokeRect(44,42,w-88,h-84);c.beginPath();c.moveTo(64,470);c.lineTo(960,470);c.stroke();
    c.fillStyle='#d7c39b';c.font='42px Georgia,serif';c.fillText('AFTER HOURS',80,132);
    c.font='118px Georgia,serif';c.fillText('SIDE A',76,284);c.font='29px monospace';c.fillText('TAPES FOR THE LONG WAY HOME',84,350,850);
    c.font='26px monospace';c.fillText(`${wallet.length} ${wallet.length===1?'CASSETTE':'CASSETTES'} / Z31`,84,546);
    finish(textures.walletCover);
  }
  if(parts.has('wallet')){
    const c=sheet(textures.walletCard,1024,640),w=1024;
    label(c,'A cassette worth keeping',56,65,912,27);
    c.fillStyle=INK;c.font='56px Georgia,serif';words(c,current?.title||'Your next tape goes here.',56,154,912,68,3);
    c.strokeStyle=GOLD;c.lineWidth=3;c.beginPath();c.moveTo(56,382);c.lineTo(968,382);c.stroke();
    label(c,current?(current.available===false?'TAPE NOT IN WALLET':current.source==='local'?(current.saved?'SAVED IN THIS CAR':'THIS SESSION'):'FROM THE ORIGINAL COLLECTION'):'ADD MUSIC AT THE HEAD UNIT',56,432,912,24);
    c.fillStyle=INK;c.font='27px Georgia,serif';
    words(c,current?.lastPlace?`Last heard at ${current.lastPlace}`:'Choose a tape. The places you hear it will find their way onto this card.',56,492,912,38,2);
    c.font='20px monospace';c.fillText(current?.favoritePreset?`KEPT PRESET / ${current.favoritePreset}`:' ',56,582,900);
    c.font='22px monospace';c.fillText(current?.lastDate?stamp(current.lastDate):' ',56,620,900);
    finish(textures.walletCard);
    const l=sheet(textures.cassetteLabel,1024,400,'#e4d6b3');l.fillStyle=RUST;l.fillRect(0,0,1024,58);l.fillStyle=INK;l.font='49px Georgia,serif';words(l,current?.title||'Waiting for music',46,148,932,58,3);
    l.font='24px monospace';l.fillText(current?.id===selectedId?'SIDE A / IN THE DECK':current?.available===false?'SIDE A / CARD ONLY':'SIDE A / READY TO LOAD',46,363,930);finish(textures.cassetteLabel);
  }
  if(parts.has('receipt'))for(const side of ['Front','Back']){
    const c=sheet(textures['receipt'+side],768,1536),w=768,h=1536;
    c.strokeStyle='#c8bca1';c.lineWidth=2;
    for(let y=25;y<h-30;y+=22){c.beginPath();c.moveTo(22,y);c.lineTo(37,y);c.moveTo(w-37,y);c.lineTo(w-22,y);c.stroke();}
    label(c,'MIDNIGHT / Z31',62,104,644,30);
    if(side==='Front'){
      c.fillStyle=INK;c.font='44px monospace';c.fillText(receipt?.kind==='trip'?'DRIVE RECORD':'LISTENING RECORD',62,185,644);
      c.fillStyle=RUST;c.font='46px Georgia,serif';let y=words(c,receipt?.place||'Somewhere after midnight',62,285,644,58,2);
      c.fillStyle=INK;c.font='26px monospace';y=words(c,receipt?stamp(receipt.date):'NO RECORD WRITTEN YET',62,y+52,644,38,2);
      label(c,receipt?.kind==='trip'?'On this drive':'What was playing',62,560,644,27);
      c.fillStyle=INK;c.font='42px Georgia,serif';words(c,receipt?.song|| (receipt?'Music not recorded':'Park somewhere and play a tape.'),62,628,644,54,4);
      const cue=Number.isFinite(receipt?.cue)?'    /    CUE '+Math.floor(receipt.cue/60)+':'+String(Math.floor(receipt.cue%60)).padStart(2,'0'):'';
      label(c,'TIME KEPT'+cue,62,943,644,25);c.fillStyle=INK;c.font='36px monospace';c.fillText(`${Math.round(receipt?.durationSeconds||0)} seconds`,62,1000,644);
      label(c,receipt?.kind==='trip'?'DISTANCE / WEATHER':'WEATHER',62,1114,644,25);c.fillStyle=INK;c.font='29px Georgia,serif';
      words(c,receipt?`${receipt.kind==='trip'?`${((receipt.distanceMeters||0)/1000).toFixed(2)} km · `:''}${receipt.weather?.label||'Weather not recorded'}`:'Your night will fill this page.',62,1168,644,43,3);
    }else{
      c.fillStyle=INK;c.font='47px Georgia,serif';c.fillText('A small proof of a night.',62,207,644);
      c.font='36px Georgia,serif';words(c,receipt?.text||'A listening slip keeps a place, a song and a little of the time spent there. There is nothing to buy.',62,324,644,53,10);
      c.fillStyle=RUST;c.font='29px monospace';words(c,receipt?`KEPT ${stamp(receipt.date)}`:'WAITING FOR THE NEXT STOP',62,1180,644,40,3);
    }
    footer(c,w,h,receiptIndex,receiptCount);finish(textures['receipt'+side]);
  }
  if(parts.has('postcard')){
    const c=sheet(textures.postcardFront,1536,1024,'#18303e'),w=1536,h=1024;
    const gradient=c.createLinearGradient(0,0,0,h);gradient.addColorStop(0,'#14273d');gradient.addColorStop(.64,'#516573');gradient.addColorStop(1,'#213c4c');c.fillStyle=gradient;c.fillRect(0,0,w,h);
    let seed=postcard?.art?.seed||31;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    if(postcard?.art?.coast){
      c.fillStyle='#234656';c.fillRect(0,600,w,424);c.strokeStyle='#b3ac8a';c.lineWidth=5;c.beginPath();c.moveTo(0,735);c.bezierCurveTo(370,570,940,850,1536,655);c.stroke();
      for(let i=0;i<32;i++){const x=random()*w,y=650+random()*270;c.fillStyle='#b5ad8750';c.fillRect(x,y,10+random()*90,3);}
      c.strokeStyle='#b4c2c4';c.lineWidth=4;c.beginPath();c.moveTo(0,602);c.lineTo(w,602);c.stroke();
    }else{
      for(let x=60;x<w;x+=100){const height=100+random()*330;c.fillStyle='#172b35';c.fillRect(x,670-height,78,height);for(let y=690-height;y<650;y+=38){c.fillStyle=random()>.45?'#cfad68':'#36505b';c.fillRect(x+20,y,8,14);c.fillRect(x+47,y,8,14);}}
      c.fillStyle='#152832';c.fillRect(0,670,w,354);c.strokeStyle='#bc9e6580';c.lineWidth=4;c.beginPath();c.moveTo(200,1024);c.lineTo(700,700);c.lineTo(1536,1024);c.stroke();
    }
    c.fillStyle='#ece0bb';c.font='26px monospace';c.fillText('ILLUSTRATED FIELD CARD / MIDNIGHT Z31',72,84,1392);
    c.font='96px Georgia,serif';words(c,postcard?.place||'A place to return to.',72,237,1392,108,2);
    c.font='33px Georgia,serif';words(c,postcard?.caption||'A postcard begins with somewhere you stop.',76,450,1280,47,2);
    c.fillStyle='#ede0bd';c.font='25px monospace';c.fillText(postcard?stamp(postcard.date):'THE ROAD IS STILL AHEAD',76,835,1360);
    // Footer uses pale ink so both side edges remain readable over the print.
    c.fillStyle=PAPER;c.fillRect(0,920,w,104);footer(c,w,h,postcardIndex,postcardCount);finish(textures.postcardFront);
    const b=sheet(textures.postcardBack,1536,1024);b.strokeStyle='#ae9f80';b.lineWidth=3;b.beginPath();b.moveTo(988,94);b.lineTo(988,862);b.stroke();
    label(b,'KEPT IN THIS CAR',74,104,840,31);b.fillStyle=INK;b.font='52px Georgia,serif';words(b,postcard?.place||'Somewhere worth keeping.',74,214,840,65,2);
    const note=postcard?.backText?.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g,value=>stamp(value));
    b.font='36px Georgia,serif';words(b,note||'Stop somewhere and listen. This card will remember the place and the song.',74,392,840,53,6);
    label(b,'LAST HEARD',1050,264,410,26);b.fillStyle=INK;b.font='36px Georgia,serif';words(b,postcard?.song||'Nothing written yet',1050,334,410,49,4);
    b.font='26px monospace';words(b,postcard?stamp(postcard.lastDate||postcard.date):'',1050,658,410,40,3);
    b.font='27px monospace';b.fillText(`${postcard?.visitCount||0} ${postcard?.visitCount===1?'VISIT':'VISITS'}`,1050,829,410);
    footer(b,w,h,postcardIndex,postcardCount);finish(textures.postcardBack);
  }
  return{walletId:current?.id||null,walletTitle:current?.title||null,receiptId:receipt?.id||null,receiptTitle:receipt?.title||null,postcardId:postcard?.id||null,postcardPlace:postcard?.place||null};
}
