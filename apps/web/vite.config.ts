import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const api = process.env.API_URL ?? 'http://localhost:3000';

/**
 * The fonts the first page is set in, preloaded from the page: otherwise the browser asks for
 * them only once the stylesheet is in and text needs them, and the text drawn meanwhile in a
 * fallback font shifts the page when they arrive. (Latin only: other scripts load as needed.)
 */
function preloadFonts(): Plugin {
  const FIRST = [
    /saira-latin-wdth-normal/,
    /titillium-web-latin-400-normal/,
    /titillium-web-latin-600-normal/,
  ];
  return {
    name: 'gapline:preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const files = Object.keys(ctx.bundle ?? {}).filter((f) => f.endsWith('.woff2'));
        return FIRST.flatMap((re) => files.filter((f) => re.test(f))).map((f) => ({
          tag: 'link',
          attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${f}`, crossorigin: '' },
          injectTo: 'head',
        }));
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), preloadFonts()],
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
