// Bundles the server (and the workspace core package) into dist/index.js; npm dependencies stay external.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts', 'src/cli/import-capture.ts'],
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  plugins: [
    {
      name: 'externalize-deps',
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, (args) =>
          args.path.startsWith('@f1dash/') ? undefined : { path: args.path, external: true },
        );
      },
    },
  ],
});
