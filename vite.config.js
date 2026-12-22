import {defineConfig} from 'vite';
// three/webgpu is ~1.25 MB minified on its own, so it gets a separate long-lived vendor chunk and
// the warning limit sits just above it. JSON (the authored cockpit meshes) is emitted as
// JSON.parse(...) which parses faster than an equivalent object literal.
export default defineConfig({json:{stringify:true},build:{target:['chrome120','edge120'],chunkSizeWarningLimit:1400,rollupOptions:{input:{game:'index.html',materials:'materials.html',launcher:'launcher.html',master:'master.html',atlas:'drive-atlas.html',breathingRoom:'breathing-room.html',breathingComparison:'breathing-comparison.html'},output:{manualChunks(id){if(id.includes('node_modules/three/'))return'three';}}}},server:{host:'127.0.0.1',port:5196,strictPort:true}});
