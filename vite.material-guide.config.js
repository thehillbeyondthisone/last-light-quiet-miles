import {defineConfig} from 'vite';
export default defineConfig({base:'./',build:{outDir:'guide-build',target:['chrome120','edge120'],assetsInlineLimit:10000000,rollupOptions:{input:'materials.html',output:{inlineDynamicImports:true}}}});
