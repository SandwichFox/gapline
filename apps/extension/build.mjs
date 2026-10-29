// Builds the extension into dist/ (load it unpacked from there in Chrome) and zips it for the
// dashboard's settings to offer, one zip per browser family, into the web app's public folder, so
// build this before the web app.
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { build } from 'esbuild';

const out = 'dist';
const downloads = '../web/public/downloads';

const { version } = JSON.parse(await fs.readFile('package.json', 'utf8'));
const shared = { ...JSON.parse(await fs.readFile('static/manifest.json', 'utf8')), version };
const manifests = {
  // Chrome, Edge and Brave run the background as a service worker.
  chrome: { ...shared, background: { service_worker: 'background.js' } },
  // Firefox runs it as a background script, and wants an ID and to know what data leaves the
  // browser: the F1 TV token, to the dashboard the user enters (asked for at install).
  firefox: {
    ...shared,
    background: { scripts: ['background.js'] },
    browser_specific_settings: {
      gecko: {
        id: 'token@f1-dash',
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['authenticationInfo'] },
      },
      // Where Firefox for Android has that question.
      gecko_android: { strict_min_version: '142.0' },
    },
  },
};

await fs.rm(out, { recursive: true, force: true });
await fs.cp('static', out, { recursive: true });
const manifestJson = (m) => JSON.stringify(m, null, 2);
await fs.writeFile(path.join(out, 'manifest.json'), manifestJson(manifests.chrome));
await build({
  entryPoints: ['src/background.ts', 'src/page.ts'],
  outdir: out,
  bundle: true,
  format: 'iife',
  target: ['chrome120', 'firefox140'],
  logLevel: 'warning',
});

const files = (await fs.readdir(out, { recursive: true, withFileTypes: true }))
  .filter((e) => e.isFile())
  .map((e) => path.relative(out, path.join(e.parentPath, e.name)).split(path.sep).join('/'))
  .sort();
const entries = await Promise.all(
  files.map(async (name) => ({ name, data: await fs.readFile(path.join(out, name)) })),
);
await fs.rm(downloads, { recursive: true, force: true });
await fs.mkdir(downloads, { recursive: true });
for (const [browser, manifest] of Object.entries(manifests)) {
  const withManifest = entries.map((e) =>
    e.name === 'manifest.json' ? { ...e, data: Buffer.from(manifestJson(manifest)) } : e,
  );
  await fs.writeFile(path.join(downloads, `f1-dash-extension-${browser}.zip`), zip(withManifest));
}

/** A zip of `entries`, deflated, with a fixed date so the same files give the same bytes. */
function zip(entries) {
  const DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01, the earliest a zip can say
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const file = Buffer.from(name);
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const method = deflated.length < data.length ? 8 : 0;
    const body = method ? deflated : data;
    const crc = zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(file.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4); // made by Unix, zip 2.0
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(file.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38); // a regular file, rw-r--r--
    central.writeUInt32LE(offset, 42);
    locals.push(local, file, body);
    centrals.push(central, file);
    offset += local.length + file.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
