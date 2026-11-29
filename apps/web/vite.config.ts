import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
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

/**
 * The start page's code, preloaded from the page: the app loads the page it opens on only once
 * its own code runs, a second round trip that the start page (where most visits begin) then
 * doesn't wait for.
 */
function preloadHome(): Plugin {
  return {
    name: 'gapline:preload-home',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const bundle = ctx.bundle ?? {};
        const chunks = Object.values(bundle).flatMap((c) => (c.type === 'chunk' ? [c] : []));
        const home = chunks.find((c) => c.facadeModuleId?.endsWith('/src/pages/Home.tsx'));
        const entry = chunks.find((c) => c.isEntry);
        if (!home) return [];
        // The page's chunk and what it imports, less what the entry loads anyway.
        const loaded = new Set([entry?.fileName, ...(entry?.imports ?? [])]);
        const files = new Set<string>();
        const visit = (file: string) => {
          if (files.has(file) || loaded.has(file)) return;
          files.add(file);
          const c = bundle[file];
          if (c?.type === 'chunk') c.imports.forEach(visit);
        };
        visit(home.fileName);
        return [...files].map((f) => ({
          tag: 'link',
          attrs: { rel: 'modulepreload', crossorigin: '', href: `/${f}` },
          injectTo: 'head',
        }));
      },
    },
  };
}

/**
 * The text reader for scanning the TV's timing tower (Tesseract), served with the app rather than
 * from a CDN: its worker, its WebAssembly builds (with and without SIMD; the worker picks one) and
 * the English model. They load only when someone scans, from a folder named after the version, so
 * browsers can keep them for good. See src/lib/sync/ocr.ts.
 */
function ocrFiles(): Plugin {
  const require = createRequire(import.meta.url);
  const tesseract = path.dirname(require.resolve('tesseract.js/package.json'));
  const core = path.dirname(
    createRequire(path.join(tesseract, 'package.json')).resolve('tesseract.js-core/package.json'),
  );
  const eng = path.dirname(require.resolve('@tesseract.js-data/eng/package.json'));
  const version = JSON.parse(readFileSync(path.join(tesseract, 'package.json'), 'utf8')).version as string;
  const dir = `assets/ocr-${version}`;
  const files: Record<string, string> = {
    'worker.min.js': path.join(tesseract, 'dist/worker.min.js'),
    'eng.traineddata.gz': path.join(eng, '4.0.0_best_int/eng.traineddata.gz'),
  };
  for (const v of ['', '-simd', '-relaxedsimd'])
    files[`tesseract-core${v}-lstm.wasm.js`] = path.join(core, `tesseract-core${v}-lstm.wasm.js`);
  return {
    name: 'gapline:ocr-files',
    config: () => ({ define: { __OCR_DIR__: JSON.stringify(`/${dir}`) } }),
    configureServer(server) {
      server.middlewares.use(`/${dir}`, (req, res, next) => {
        const file = files[(req.url ?? '').replace(/^\//, '').split('?')[0]!];
        if (!file) return next();
        res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      for (const [name, file] of Object.entries(files))
        this.emitFile({ type: 'asset', fileName: `${dir}/${name}`, source: readFileSync(file) });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), preloadFonts(), preloadHome(), ocrFiles()],
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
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
