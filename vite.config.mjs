import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Bundle the full application module graph into the existing offline app.js.
// The Python builder supplies a temporary output directory and owns deployment.
export default defineConfig({
  base: './',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    target: 'es2020',
    minify: true,
    lib: {
      entry: fileURLToPath(new URL('./src/app/loader.ts', import.meta.url)),
      name: 'KuzavinisApp',
      formats: ['iife'],
      fileName: () => 'application.js',
      cssFileName: 'app',
    },
    license: { fileName: 'THIRD_PARTY_LICENSES.md' },
  },
});
