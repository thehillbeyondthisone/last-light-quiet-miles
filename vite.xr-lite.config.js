import {defineConfig} from 'vite';
import {readFileSync} from 'node:fs';
import {questDevPlugin} from './tools/quest/devPlugin.mjs';

// A separate entry, output and asset boundary. The full game's config stays untouched.
export default defineConfig({
  publicDir:false,
  plugins:[questDevPlugin(),{name:'xr-lite-package',configureServer(server){
    server.middlewares.use((request,response,next)=>{const url=new URL(request.url,'http://localhost');if(url.pathname==='/'){response.writeHead(302,{Location:`/xr-lite.html${url.search}`});response.end();}else next();});
    server.middlewares.use('/LICENSE.txt',(_request,response)=>{response.setHeader('Content-Type','text/plain; charset=utf-8');response.end(readFileSync(new URL('./LICENSE',import.meta.url),'utf8'));});
  },generateBundle(){
    const license=readFileSync(new URL('./LICENSE',import.meta.url),'utf8');
    const threeLicense=readFileSync(new URL('./node_modules/three/LICENSE',import.meta.url),'utf8');
    this.emitFile({type:'asset',fileName:'LICENSE.txt',source:`Midnight Coast / XR Lite\nBased on Threejs-Punk by Anderson Mancini and Sunag.\n\n${license}\n\nThree.js\n${threeLicense}`});
    this.emitFile({type:'asset',fileName:'index.html',source:'<!doctype html><meta charset="utf-8"><title>Midnight Coast / XR Lite</title><script>location.replace("./xr-lite.html"+location.search+location.hash)</script><a href="./xr-lite.html">Open Midnight Coast XR Lite</a>'});
  }}],
  build:{outDir:'dist-xr-lite',target:['chrome120','edge120'],chunkSizeWarningLimit:1400,rollupOptions:{input:'xr-lite.html',output:{manualChunks(id){if(id.includes('node_modules/three/'))return 'three';}}}},
  server:{host:'127.0.0.1',port:5197,strictPort:true},
  preview:{host:'127.0.0.1',port:5197,strictPort:true},
});
