// Static public site (GitHub Pages): `npm run build:pages` writes dist-pages/. It works under any folder because
// every root-absolute URL is made relative. public/ is copied from an allowlist, never wholesale: the original alley
// models, billboard videos, sky painting and upstream sounds have no clear redistribution rights.
import {defineConfig} from 'vite';
import fs from 'node:fs/promises';
import path from 'node:path';

const outDir='dist-pages';
const allowed=['audio','audio-credits.html','journey','launcher','libs','notices','props','yokohama','east-port',
  'artwork/menu-rain.svg','artwork/midnight-waterfront.png',
  'models/z31-master.glb','models/z31-master-lod1.glb','models/z31-master-lod2.glb','models/z31-seats-crease.png'];
const mainEntry=/\/src\/z31\/main\.js$/;
const denied=/(?:^|\/)(?:nsane|upstream)\.png$|README\.md$/;
const code=/(["'`])\/(?=(?:audio|journey|launcher|libs|notices|props|yokohama|east-port|artwork|models)\/|(?:launcher|master|audio-credits)\.html|\?(?:scene|drive)=)/g;

async function files(root,relative=''){
  const out=[];
  for(const entry of await fs.readdir(path.join(root,relative),{withFileTypes:true})){
    const name=path.posix.join(relative,entry.name);
    if(entry.isDirectory())out.push(...await files(root,name));else out.push(name);
  }
  return out;
}

const publicSite={
  name:'public-site',enforce:'pre',
  transform(source,id){
    if(/\/src\/.*\.js$/.test(id.replaceAll('\\','/')))return{code:source.replace(code,'$1./'),map:null};
  },
  transformIndexHtml:{order:'post',handler(html,{filename}){
    let page=html.replace(/(href|src)="\/(?!\/)/g,'$1="./').replace('src="./launcher/nsane.png"','src="./launcher/coast.png"')
      .replace(' upstream — local VR night drive',' — night drive');
    // The bare address opens the launcher; a drive link goes straight to the game.
    if(filename.endsWith('index.html'))page=page.replace(/<meta charset="UTF-8">/i,`$&<script>if(!/[?&](scene|drive|pipeline)=/.test(location.search))location.replace('./launcher.html')</script>`);
    return page;
  }},
  generateBundle(_,bundle){
    const main=Object.values(bundle).find(chunk=>chunk.type==='chunk'&&Object.keys(chunk.modules).some(id=>mainEntry.test(id)));
    const cyclic=Object.values(bundle).filter(chunk=>chunk.type==='chunk'&&chunk.imports.includes(main.fileName)).map(chunk=>chunk.fileName);
    if(cyclic.length)this.error(`These chunks import from the game's main chunk and would hang startup: ${cyclic.join(', ')}`);
  },
  async closeBundle(){
    for(const entry of allowed)await fs.cp(path.join('public',entry),path.join(outDir,entry),{recursive:true,filter:file=>!denied.test(file.replaceAll('\\','/'))});
    for(const name of await files(outDir)){
      if(name.endsWith('.css')){
        const file=path.join(outDir,name);
        await fs.writeFile(file,(await fs.readFile(file,'utf8')).replace(/url\((['"]?)\/(?!\/)/g,'url($1../'));continue;
      }
      if(!/\.(?:html|json|txt)$/.test(name)||name.startsWith('assets/'))continue;
      const file=path.join(outDir,name),before=await fs.readFile(file,'utf8');
      const up='../'.repeat(name.split('/').length-1)||'./';
      let after=before.replace(/[A-Z]:(?:\\\\|\\|\/)+Users(?:\\\\|\\|\/)+[^"'\\/]+(?:\\\\|\\|\/)+[^"'\n]*?(?=[^"'\\/\n]+["'\n])/g,'');
      if(name.endsWith('.html'))after=after.replace(/(href|src)="\/(?!\/)/g,`$1="${up}`);
      if(after!==before)await fs.writeFile(file,after);
    }
    await fs.writeFile(path.join(outDir,'.nojekyll'),'');
  }
};

export default defineConfig({base:'./',publicDir:false,json:{stringify:true},plugins:[publicSite],
  build:{outDir,emptyOutDir:true,target:['chrome120','edge120'],chunkSizeWarningLimit:1400,
    rollupOptions:{input:{game:'index.html',launcher:'launcher.html',master:'master.html'},
      output:{manualChunks(id,{getModuleInfo}){
      if(id.includes('node_modules/three/'))return'three';
      // main.js uses top-level await, so a lazy chunk that imports from main's chunk deadlocks startup.
      // Modules shared by main and a lazily loaded module therefore get a chunk of their own.
      if(!id.includes('/src/')||mainEntry.test(id))return;
      const roots=new Set(),seen=new Set(),walk=module=>{
        if(seen.has(module))return;seen.add(module);
        const info=getModuleInfo(module);
        if(info.isEntry||info.dynamicImporters.length)roots.add(module);
        info.importers.forEach(walk);
      };
      walk(id);
      if(!getModuleInfo(id).dynamicImporters.length&&roots.size>1&&[...roots].some(root=>mainEntry.test(root)))return'shared';
    }}}}});