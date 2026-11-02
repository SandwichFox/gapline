import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkDocuments } from './check-docs.mjs';

async function fixture(t, files) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'gapline-docs-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
  return root;
}

test('checks inline, reference and HTML links and images, including encoded paths', async (t) => {
  const root = await fixture(t, {
    'README.md':
      '[guide][g]\n\n[g]: docs/guide.md#hello-world\n\n![image](image%20one.svg)\n<a href="/docs/guide.md#custom">Guide</a>\n<img src="image%20one.svg">',
    'docs/guide.md': '# Hello *world*\n\n<a id="custom"></a>\n\n[Home](../README.md)',
    'image one.svg': '<svg/>',
  });
  assert.deepEqual(await checkDocuments(root, ['README.md', 'docs/guide.md']), []);
});

test('recognizes duplicate, Unicode, code and HTML heading anchors', async (t) => {
  const root = await fixture(t, {
    'README.md':
      '# Café & `code`\n\n# Repeat\n\n# Repeat\n\n<h2>HTML heading</h2>\n\n[one](#caf%C3%A9--code) [two](#repeat-1) [three](#html-heading)',
  });
  assert.deepEqual(await checkDocuments(root, ['README.md']), []);
});

test('reports missing files, images and sections with the source document', async (t) => {
  const root = await fixture(t, {
    'README.md':
      '[missing](absent.md)\n\n![missing image](absent.png)\n\n[section](guide.md#absent)\n\n<img src="gone.svg">',
    'guide.md': '# Present',
  });
  const errors = await checkDocuments(root, ['README.md']);
  assert.equal(errors.length, 4);
  assert.ok(errors.every((error) => error.startsWith('README.md:')));
  assert.ok(errors.some((error) => error.includes('missing section #absent')));
});

test('ignores code examples, comments and external URLs without network requests', async (t) => {
  const root = await fixture(t, {
    'README.md':
      '`[example](missing.md)`\n\n```html\n<img src="missing.png">\n```\n\n<!-- [hidden](missing.md) -->\n\n[private](https://example.invalid/private) ![badge](https://example.invalid/badge) [email](mailto:dev@example.invalid) <a href="//example.invalid">external</a>',
  });
  assert.deepEqual(await checkDocuments(root, ['README.md']), []);
});

test('rejects empty targets, invalid encoding and paths outside the repository', async (t) => {
  const root = await fixture(t, {
    'README.md': '[empty]()\n\n[bad](%zz.md)\n\n[outside](../outside.md)',
  });
  const errors = await checkDocuments(root, ['README.md']);
  assert.equal(errors.length, 3);
  assert.ok(errors.some((error) => error.includes('empty link target')));
  assert.ok(errors.some((error) => error.includes('invalid URL encoding')));
  assert.ok(errors.some((error) => error.includes('outside the repository')));
});
