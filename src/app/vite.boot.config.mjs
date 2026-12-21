import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Render the static loading shell at build time using the same React components.
export default defineConfig({
  build: {
    ssr: fileURLToPath(new URL('./renderBoot.tsx', import.meta.url)),
    rolldownOptions: { output: { entryFileNames: 'boot.mjs', format: 'es' } },
  },
});
