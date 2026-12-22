import {defineConfig} from 'vite';
export default defineConfig({publicDir:false,build:{outDir:'experiments/bronze-fractal/build',emptyOutDir:true,target:'chrome120',rollupOptions:{input:'experiments/bronze-fractal/index.html'}}});

