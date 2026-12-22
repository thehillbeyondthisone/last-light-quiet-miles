import './style.css';

const root=document.querySelector('#atlas');
const element=(tag,className,text)=>{
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text!==undefined)node.textContent=text;
  return node;
};
let data;
try {
  const response=await fetch('/atlas/manifest.json');
  if(!response.ok)throw new Error('Atlas data unavailable');
  data=await response.json();
  if(!Array.isArray(data.maps)||data.maps.length!==4||!data.overview)throw new Error('Atlas data incomplete');
} catch {
  data=undefined;
  const error=element('main','intro');
  error.setAttribute('role','alert');
  error.append(element('p','eyebrow','MIDNIGHT / Z31'),element('h1',null,'The maps could not load.'),element('p','intro-copy','Reload the page or rebuild the latest version from the garage.'));
  const back=element('a','drive-link','Return to garage ↗');back.href='/launcher.html';error.append(back);root.append(error);
}
if(data){
const header=element('header','atlas-header');
const home=element('a','wordmark','MIDNIGHT / Z31');home.href='/launcher.html';
const back=element('a','back-link','Back to garage ↗');back.href='/launcher.html';
header.append(home,back);
const intro=element('div','intro');
intro.append(element('p','eyebrow','THE DRIVE ATLAS'),element('h1',null,'Find the long way home.'),element('p','intro-copy','Four places to drive. One car at the center of it all.'));
const navigation=element('nav','map-tabs');navigation.setAttribute('aria-label','Drive maps');
const overviewButton=element('button','map-tab','All roads · same scale');overviewButton.type='button';overviewButton.dataset.map='overview';navigation.append(overviewButton);
for(const map of data.maps){const button=element('button','map-tab',map.title);button.type='button';button.dataset.map=map.id;navigation.append(button);}
const content=element('main','map-layout');content.id='atlas-content';
const figure=element('figure','map-figure');
const image=element('img','map-image');image.decoding='async';
const caption=element('figcaption','map-caption');figure.append(image,caption);
image.addEventListener('error',()=>{image.hidden=true;caption.textContent='This map image could not load. Reload the page or rebuild the latest version from the garage.';caption.setAttribute('role','alert');});
const details=element('aside','map-details');content.append(figure,details);
const footer=element('footer','atlas-footer');footer.append(element('span',null,'Built from the roads and collision boundaries in this project.'));
const sourceLink=element('a',null,'Map data © OpenStreetMap contributors');sourceLink.href='https://www.openstreetmap.org/copyright';sourceLink.target='_blank';sourceLink.rel='noreferrer';footer.append(sourceLink);
root.append(header,intro,navigation,content,footer);

function select(id,{updateURL=true}={}){
  const map=data.maps.find(map=>map.id===id);
  if(!map)id='overview';
  for(const button of navigation.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.map===id));
  details.replaceChildren();content.classList.toggle('is-overview',!map);
  image.hidden=false;caption.removeAttribute('role');
  if(map){
    image.src=map.image;image.alt=`${map.title}: ${map.description}`;
    caption.textContent=`${map.axis==='N'?'North':'Route −Z'} is up. Scale is shown on the map. Ring marks the starting position.`;
    details.append(element('p','eyebrow',map.tag),element('h2',null,map.title),element('p','subtitle',map.subtitle));
    const measure=element('div','measure');measure.append(element('strong',null,map.metric),element('span',null,map.metricLabel));details.append(measure);
    const second=element('div','secondary-measure');second.append(element('strong',null,map.secondMetric),element('span',null,map.secondLabel));details.append(second);
    details.append(element('p','description',map.description));
    const legend=element('ul','legend');
    for(const [kind,label] of map.legend){const item=element('li');item.append(element('i',`legend-mark ${kind}`),document.createTextNode(label));legend.append(item);}
    details.append(legend);
    const drive=element('a','drive-link','Take this drive ↗');drive.href=map.href;details.append(drive);
    const notes=element('details','map-notes'),summary=element('summary',null,'Map notes & sources');notes.append(summary,element('p',null,map.limitations));
    if(map.sourceDate)notes.append(element('p',null,`${map.attribution} · local extract ${map.sourceDate} · ODbL 1.0.`));
    const sources=element('ul','sources');for(const source of map.sources)sources.append(element('li',null,source));notes.append(sources);details.append(notes);
  }else{
    image.src=data.overview;image.alt='All four driveable areas at one scale. Midnight Coast and Yokohama contain kilometer-scale circuits; Original Alley and East Port are short finite streets.';
    caption.textContent='All four panels use the same meters-per-pixel scale. Choose a drive above for a detailed map.';
    details.append(element('p','eyebrow','THE GEOGRAPHY'),element('h2',null,'Four places. Three scales of ambition.'),element('p','description','Midnight Coast is the longest authored journey. Yokohama is the real waterfront. Original Alley is the dense showcase. East Port is a short modular street.'));
    const summary=element('ul','overview-list');
    for(const m of data.maps){const item=element('li');item.append(element('strong',null,m.title),element('span',null,`${m.metric} · ${m.metricLabel}`));summary.append(item);}
    details.append(summary,element('p','description','NSANE shares Midnight Coast’s roads. It adds music-led pacing and presentation; it does not add another world.'),element('p','overview-note','Road crossings in plan do not establish junctions. Other Yokohama road corridors are not all certified full-car routes. Original Alley uses the recorded runtime collision map.'));
  }
  if(updateURL){const url=new URL(location.href);url.hash=id;history.replaceState(null,'',url);}
}
navigation.addEventListener('click',event=>{const button=event.target.closest('button[data-map]');if(button)select(button.dataset.map);});
window.addEventListener('hashchange',()=>select(location.hash.slice(1),{updateURL:false}));
select(location.hash.slice(1),{updateURL:false});
}
