// Brotli and gzip copies of the built app's text files, next to them (app.js.br, app.js.gz): the
// server sends the one the browser takes, compressed once here rather than on every request.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const dist = path.resolve(import.meta.dirname, '../dist');
const TEXT = /\.(?:js|css|html|svg|json|webmanifest|txt)$/;

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) yield* files(file);
    else if (TEXT.test(name)) yield file;
  }
}

let raw = 0;
let br = 0;
for (const file of files(dist)) {
  const data = readFileSync(file);
  // Too small to be worth it.
  if (data.length < 1024) continue;
  const b = brotliCompressSync(data, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: data.length },
  });
  writeFileSync(`${file}.br`, b);
  writeFileSync(`${file}.gz`, gzipSync(data, { level: 9 }));
  raw += data.length;
  br += b.length;
}
console.log(`compressed ${(raw / 1024).toFixed(0)} KB of text to ${(br / 1024).toFixed(0)} KB (brotli)`);
