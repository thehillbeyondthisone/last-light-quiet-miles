import fs from 'node:fs/promises';
import path from 'node:path';
let html=await fs.readFile('guide-build/materials.html','utf8');
const script=/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/,css=/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/;
const jsPath=script.exec(html)?.[1],cssPath=css.exec(html)?.[1];if(!jsPath)throw new Error('Guide JS bundle missing');
const js=await fs.readFile(path.join('guide-build',jsPath),'utf8');html=html.replace(script,()=>'<script type="module">'+js.replaceAll('</script','<\\/script')+'</script>');
if(cssPath){const style=await fs.readFile(path.join('guide-build',cssPath),'utf8');html=html.replace(css,()=>'<style>'+style+'</style>');}
html=html.replace(/<link rel="modulepreload"[^>]*>/g,'');
const notices=await Promise.all(['LICENSE','node_modules/three/LICENSE'].map(f=>fs.readFile(f,'utf8')));
html=html.replace('</head>',()=>'<!-- Project and Three.js MIT notices retained:\n'+notices.join('\n\n')+'\n--></head>');
await fs.writeFile('Z31 Materials Guide.html',html);console.log(JSON.stringify({file:'Z31 Materials Guide.html',bytes:Buffer.byteLength(html),externalScripts:html.match(/<script[^>]+src=/g),externalStyles:html.match(/<link[^>]+stylesheet/g)}));
