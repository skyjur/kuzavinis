import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// During migration, bundle the React island into the existing offline app.js.
// The Python builder supplies a temporary output directory and owns deployment.
export default defineConfig({
  base: './',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    target: 'es2020',
    minify: true,
    lib: {
      entry: fileURLToPath(new URL('./src/ui/mountWelcome.jsx', import.meta.url)),
      name: 'KuzavinisReact',
      formats: ['iife'],
      fileName: () => 'react-ui.js',
    },
    license: { fileName: 'THIRD_PARTY_LICENSES.md' },
  },
});
