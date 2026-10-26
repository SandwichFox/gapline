// Shrinks an installed node_modules to what the server needs on one platform (linux, glibc):
// onnxruntime for that architecture only and without its GPU providers, no WebAssembly runtime,
// and only the Node build of transformers.js. Usage: node prune.mjs <node_modules> <x64|arm64>

import fs from 'node:fs';
import path from 'node:path';

const [dir, arch] = process.argv.slice(2);
if (!dir || !['x64', 'arm64'].includes(arch)) {
  console.error('usage: node prune.mjs <node_modules> <x64|arm64>');
  process.exit(1);
}
const rm = (p) => fs.rmSync(path.join(dir, p), { recursive: true, force: true });
const list = (p) => (fs.existsSync(path.join(dir, p)) ? fs.readdirSync(path.join(dir, p)) : []);

// onnxruntime-node ships every platform; keep linux/<arch>. The binding loads libonnxruntime.so.1,
// of which the versioned file is a copy.
const ort = 'onnxruntime-node/bin/napi-v3';
for (const os of list(ort)) if (os !== 'linux') rm(`${ort}/${os}`);
for (const a of list(`${ort}/linux`)) if (a !== arch) rm(`${ort}/linux/${a}`);
for (const f of list(`${ort}/linux/${arch}`))
  if (/providers_(cuda|tensorrt)|^libonnxruntime\.so\.\d+\.\d+\.\d+$/.test(f))
    rm(`${ort}/linux/${arch}/${f}`);

// The browser runtime; the Node build of transformers.js uses onnxruntime-node.
rm('onnxruntime-web');

// transformers.js: the CommonJS Node build is all the server loads.
const tf = '@huggingface/transformers';
for (const f of list(`${tf}/dist`)) if (f !== 'transformers.node.cjs') rm(`${tf}/dist/${f}`);
rm(`${tf}/src`);
rm(`${tf}/types`);

// sharp: only the glibc build for this architecture.
for (const p of list('@img'))
  if (/musl|wasm|darwin|win32/.test(p) || (/-(x64|arm64)$/.test(p) && !p.endsWith(`-${arch}`)))
    rm(`@img/${p}`);

// Source maps and type declarations are of no use at run time.
const walk = (p) => {
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    const f = path.join(p, e.name);
    if (e.isDirectory()) walk(f);
    else if (/\.(map|d\.ts|d\.mts|d\.cts|md)$/.test(e.name)) fs.rmSync(f);
  }
};
walk(dir);
