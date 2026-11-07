import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = process.env.API_URL ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': api,
      '/ws': { target: api.replace(/^http/, 'ws'), ws: true },
    },
  },
  build: {
    sourcemap: true,
    // mapbox-gl (the 3D track map) is a chunk of almost 1.9 MB of its own, loaded only when used.
    chunkSizeWarningLimit: 2000,
    rolldownOptions: {
      output: {
        // Pages load as chunks of their own (see App.tsx). The icons they share go together,
        // rather than as a dozen files of a few hundred bytes each. (Only leaf modules like these:
        // grouping modules that import each other can run them in the wrong order.)
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [{ name: 'icons', test: /[\\/]node_modules[\\/]lucide-react[\\/]/ }],
        },
      },
    },
  },
  test: { name: 'web', include: ['src/**/*.test.ts'] },
} as never);
