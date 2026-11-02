import { execFileSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import GithubSlugger from 'github-slugger';
import { marked } from 'marked';
import { parseFragment } from 'parse5';

const isMarkdown = (file) => /\.md(?:own|arkdown)?$/i.test(file);

// Parse Markdown and HTML rather than matching link-shaped text inside code examples.
function documentInfo(source) {
  const links = [];
  const anchors = new Set();
  const slugger = new GithubSlugger();
  const text = (node) => node.value ?? (node.childNodes ?? []).map(text).join('');
  function visit(node) {
    const attrs = Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]));
    if (attrs.id) anchors.add(attrs.id);
    if (node.tagName === 'a' && attrs.name) anchors.add(attrs.name);
    if (/^h[1-6]$/.test(node.tagName ?? '')) anchors.add(slugger.slug(text(node)));
    if (node.tagName === 'a' && attrs.href !== undefined) links.push(attrs.href);
    if (node.tagName === 'img' && attrs.src !== undefined) links.push(attrs.src);
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(parseFragment(marked.parse(source)));
  return { links, anchors };
}

/** Check repository-local targets; external URLs intentionally require no credentials or network. */
export async function checkDocuments(root, files) {
  root = path.resolve(root);
  const errors = [];
  const cache = new Map();
  const info = async (file) => {
    if (!cache.has(file)) cache.set(file, documentInfo(await readFile(file, 'utf8')));
    return cache.get(file);
  };
  for (const file of files.filter(isMarkdown)) {
    const source = path.resolve(root, file);
    for (const link of (await info(source)).links) {
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(link)) continue;
      const report = (reason) => errors.push(`${file}: ${JSON.stringify(link)} — ${reason}`);
      if (!link) {
        report('empty link target');
        continue;
      }
      try {
        const hash = link.indexOf('#');
        const fragment = hash < 0 ? '' : decodeURIComponent(link.slice(hash + 1));
        const pathname = decodeURIComponent((hash < 0 ? link : link.slice(0, hash)).split('?')[0]);
        const target = pathname
          ? path.resolve(pathname.startsWith('/') ? root : path.dirname(source), pathname.replace(/^\//, ''))
          : source;
        const relative = path.relative(root, target);
        if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
          report('target is outside the repository');
          continue;
        }
        const targetStat = await stat(target);
        if (
          fragment &&
          targetStat.isFile() &&
          isMarkdown(target) &&
          !(await info(target)).anchors.has(fragment)
        ) {
          report(`missing section #${fragment} in ${path.relative(root, target)}`);
        }
      } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') report('target does not exist');
        else if (error instanceof URIError) report('invalid URL encoding');
        else throw error;
      }
    }
  }
  return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  // Include new, unignored docs locally as well as committed files in CI.
  const files = [
    ...new Set(
      execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
        cwd: root,
        encoding: 'utf8',
      })
        .split('\0')
        .filter(Boolean),
    ),
  ];
  const errors = await checkDocuments(root, files);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(
      `Checked local links, images and section anchors in ${files.filter(isMarkdown).length} Markdown files.`,
    );
  }
}
