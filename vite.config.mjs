export default {base:'./',
 resolve:{alias:{three:new URL('./three.module.js',import.meta.url).pathname}},
 build:{outDir:'dist-space',emptyOutDir:true,minify:true,chunkSizeWarningLimit:3000,
  rollupOptions:{output:{format:'iife',entryFileNames:'bundle.js',assetFileNames:'[name][extname]'}}}};
