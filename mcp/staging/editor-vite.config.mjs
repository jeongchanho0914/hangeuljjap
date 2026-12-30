import { defineConfig } from 'vite';
import path from 'node:path';
// Separate client-only build; the Worker build follows with the normal starter config.
export default defineConfig({root:path.resolve('editor-src'),publicDir:false,build:{outDir:path.resolve('public'),emptyOutDir:false,rollupOptions:{input:path.resolve('editor-src/index.html')}}});
