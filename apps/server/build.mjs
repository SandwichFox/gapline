// Bundles the server with all its dependencies into dist/, so the runtime needs no node_modules.
import { build } from 'esbuild';

await build({
  entryPoints: [
    'src/index.ts',
    'src/cli/import-capture.ts',
    'src/cli/generate-demo.ts',
    'src/cli/game-demo.ts',
    'src/cli/game-replay.ts',
    // The speech worker thread, loaded by src/radio/engine.ts.
    { in: 'src/radio/worker.ts', out: 'radio-worker' },
  ],
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  // Optional native speed-ups of ws; it falls back to JavaScript without them.
  external: ['bufferutil', 'utf-8-validate'],
  // Some bundled CommonJS dependencies call require(); give ESM output a real one.
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
  logLevel: 'warning',
});
