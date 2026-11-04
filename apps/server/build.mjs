// Bundles the server with all its dependencies into dist/, so the runtime needs no node_modules.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

// The build's version, branch and commit. Docker builds pass the branch and commit in
// GAPLINE_BRANCH and GAPLINE_COMMIT (the image has no .git); elsewhere git provides them.
const git = (...args) => {
  try {
    return (
      execFileSync('git', args, { stdio: ['ignore', 'pipe', 'ignore'] })
        .toString()
        .trim() || null
    );
  } catch {
    return null;
  }
};
const buildInfo = {
  version: JSON.parse(readFileSync('package.json', 'utf8')).version ?? null,
  branch: process.env.GAPLINE_BRANCH?.trim() || git('rev-parse', '--abbrev-ref', 'HEAD'),
  commit: process.env.GAPLINE_COMMIT?.trim() || git('rev-parse', 'HEAD'),
};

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
  define: { __BUILD_INFO__: JSON.stringify(buildInfo) },
  // Optional native speed-ups of ws; it falls back to JavaScript without them.
  external: ['bufferutil', 'utf-8-validate'],
  // Some bundled CommonJS dependencies call require(); give ESM output a real one.
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
  logLevel: 'warning',
});
