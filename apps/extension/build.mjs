// Builds the extension for each browser family into dist/chrome and dist/firefox (load it unpacked
// from there), and zips both and the source (for addons.mozilla.org's review, see REVIEW.md) into
// dist/, with Mozilla's signed build of this version where there is one. When built in the
// repository, these also go into the web app's public folder for the dashboard's settings to offer,
// so build this before the web app.
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { build } from 'esbuild';

const out = 'dist';
const downloads = '../web/public/downloads';
const root = '../..';
/** The source as reviewers build it, from the repository's root (see REVIEW.md). */
const SOURCES = ['tsconfig.base.json', 'packages/core/package.json', 'packages/core/src/protocol/token.ts'];
const OWN_SOURCES = ['package.json', 'build.mjs', 'tsconfig.json', 'REVIEW.md', 'src', 'static'];

// chromeWebStore: the extension's page on the Chrome Web Store, once it is there (see store/).
const { version, chromeWebStore } = JSON.parse(await fs.readFile('package.json', 'utf8'));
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
        // Mozilla knows the add-on by this id from before the rename to Gapline; it stays.
        id: 'token@f1-dash',
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['authenticationInfo'] },
      },
      // Where Firefox for Android has that question.
      gecko_android: { strict_min_version: '142.0' },
    },
  },
};

// Bundled, not minified: one script for the background, one for the popup and settings pages, and
// one for formula1.com's pages (the sign-in).
const { outputFiles } = await build({
  entryPoints: ['src/background.ts', 'src/page.ts', 'src/content.ts'],
  outdir: out,
  bundle: true,
  format: 'iife',
  target: ['chrome120', 'firefox140'],
  write: false,
  logLevel: 'warning',
});
const statics = await read('static');

await fs.rm(out, { recursive: true, force: true });
const zips = {};
const built = {};
for (const [browser, manifest] of Object.entries(manifests)) {
  const files = [
    ...statics.filter((f) => f.name !== 'manifest.json'),
    { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2)) },
    ...outputFiles.map((f) => ({ name: path.basename(f.path), data: Buffer.from(f.contents) })),
  ].sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const f of files) {
    const file = path.join(out, browser, f.name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, f.data);
  }
  built[browser] = files;
  zips[`gapline-extension-${browser}.zip`] = zip(files);
}

// The source, laid out as in the repository, with a workspace of just these two packages.
const source = [
  ...(await Promise.all(SOURCES.map((name) => read(path.join(root, name), name)))).flat(),
  ...(await Promise.all(OWN_SOURCES.map((name) => read(name, `apps/extension/${name}`)))).flat(),
  { name: 'README.md', data: await fs.readFile('REVIEW.md') },
  {
    name: 'package.json',
    data: Buffer.from(
      JSON.stringify(
        {
          name: 'gapline-extension-source',
          private: true,
          packageManager: 'pnpm@10.28.0',
          engines: { node: '>=22.12' },
          scripts: { build: 'pnpm --filter @gapline/extension build' },
        },
        null,
        2,
      ),
    ),
  },
  {
    name: 'pnpm-workspace.yaml',
    data: Buffer.from(
      'packages:\n  - apps/extension\n  - packages/core\n\nonlyBuiltDependencies:\n  - esbuild\n',
    ),
  },
].filter((f) => !f.name.endsWith('.test.ts'));
zips['gapline-extension-source.zip'] = zip(source.sort((a, b) => (a.name < b.name ? -1 : 1)));

// Mozilla's signed build of this version (see signed/README.md), offered instead of the zip when
// it is exactly this build: Firefox installs it from the dashboard's page.
const signedFile = `signed/gapline-extension-firefox-${version}.xpi`;
const signed = (await exists(signedFile)) ? await fs.readFile(signedFile) : undefined;
const signedOk = signed !== undefined && isSignedBuildOf(unzip(signed), built.firefox);
if (signed && !signedOk)
  console.warn(`${signedFile} is not this build of ${version}; the dashboard offers the unsigned zip`);
if (signedOk) zips['gapline-extension-firefox.xpi'] = signed;
// What the dashboard's settings offer: for Firefox the signed build or the zip, for Chrome its
// page on the Chrome Web Store (which installs it) where there is one, besides the zip.
zips['extension.json'] = Buffer.from(
  JSON.stringify({
    version,
    firefox: signedOk ? 'gapline-extension-firefox.xpi' : 'gapline-extension-firefox.zip',
    signed: signedOk,
    ...(chromeWebStore ? { chromeWebStore } : {}),
  }),
);

for (const [name, data] of Object.entries(zips)) await fs.writeFile(path.join(out, name), data);
if (await exists(path.dirname(downloads))) {
  await fs.rm(downloads, { recursive: true, force: true });
  await fs.mkdir(downloads, { recursive: true });
  for (const [name, data] of Object.entries(zips)) await fs.writeFile(path.join(downloads, name), data);
}

/** A signed .xpi is a build when it has Mozilla's signature and, besides it, exactly its files. */
function isSignedBuildOf(entries, files) {
  const own = [...entries.keys()].filter((name) => !name.startsWith('META-INF/'));
  return (
    entries.has('META-INF/mozilla.rsa') &&
    own.length === files.length &&
    files.every((f) => entries.get(f.name)?.equals(f.data))
  );
}

/** The files in a zip, read through its central directory. */
function unzip(data) {
  const files = new Map();
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let at = data.readUInt32LE(end + 16);
  for (let i = 0; i < data.readUInt16LE(end + 10); i++) {
    const nameLength = data.readUInt16LE(at + 28);
    const name = data.toString('utf8', at + 46, at + 46 + nameLength);
    const local = data.readUInt32LE(at + 42);
    const start = local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28);
    const body = data.subarray(start, start + data.readUInt32LE(at + 20));
    files.set(name, data.readUInt16LE(at + 10) === 8 ? zlib.inflateRawSync(body) : body);
    at += 46 + nameLength + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
  }
  return files;
}

/** The files at `from` (a file or a folder), named from `as`, with / between folders. */
async function read(from, as = '') {
  if (!(await fs.stat(from)).isDirectory()) return [{ name: as, data: await fs.readFile(from) }];
  const entries = await fs.readdir(from, { recursive: true, withFileTypes: true });
  return Promise.all(
    entries
      .filter((e) => e.isFile())
      .map(async (e) => {
        const rel = path.relative(from, path.join(e.parentPath, e.name)).split(path.sep).join('/');
        return { name: as ? `${as}/${rel}` : rel, data: await fs.readFile(path.join(e.parentPath, e.name)) };
      }),
  );
}

async function exists(file) {
  return fs.access(file).then(
    () => true,
    () => false,
  );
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
