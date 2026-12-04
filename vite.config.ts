import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@tyron/engine': resolve(__dirname, 'packages/engine/src'),
      '@tyron/shared': resolve(__dirname, 'packages/shared/src'),
      '@tyron/simulation': resolve(__dirname, 'packages/simulation/src'),
    },
  },
  server: { port: 5173, strictPort: true },
  build: { target: 'es2022', sourcemap: true },
});
