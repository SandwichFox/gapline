#!/usr/bin/env node
// Runs what the GitHub workflows run (.github/workflows/ci.yml and docker.yml) on this computer:
// format, docs, lint, typecheck, unit tests, build and e2e, and the Docker image for amd64 and
// arm64 with its smoke test, pushed to ghcr.io if asked. Interactive in a terminal:
//
//   pnpm actions                    pick what to run
//   pnpm actions --ci               all CI checks
//   pnpm actions --docker --push    the image, pushed to ghcr.io (after `docker login ghcr.io`)
//   pnpm actions --help             everything else
//
// Each step's output goes to .actions/<time>/; the screen shows the last lines of what runs, and
// how long each job took the last time. After a failure, r runs the failed jobs again and Enter
// opens a failed step's log. On a Mac, a notification says when a longer run is done.

import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const IMAGE = 'ghcr.io/sandwichfox/gapline';
export const PLATFORMS = ['amd64', 'arm64'];
const BUILDER = 'gapline';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ─── What to run ────────────────────────────────────────────────────────────────────────────────

/** The image's tags, as docker/metadata-action gives them in docker.yml. */
export function imageTags({ branch, sha, tag }) {
  const tags = [`${IMAGE}:sha-${sha.slice(0, 7)}`];
  if (branch === 'main') tags.unshift(`${IMAGE}:latest`);
  const v = /^v(\d+)\.(\d+)\.(\d+)(-[\w.]+)?$/.exec(tag ?? '');
  if (v) {
    tags.push(`${IMAGE}:${v[1]}.${v[2]}.${v[3]}${v[4] ?? ''}`);
    if (!v[4]) tags.push(`${IMAGE}:${v[1]}.${v[2]}`);
  }
  return tags;
}

/** The speech packages are native code for each platform: they must load in the image. */
export function smokeScript(arch) {
  return [
    "const r = require('module').createRequire('/app/radio-ml/package.json');",
    "r('@huggingface/transformers');",
    "import(require('url').pathToFileURL(r.resolve('mpg123-decoder')).href)",
    `  .then(() => console.log('${arch}: speech packages load'));`,
  ].join('\n');
}

/**
 * The jobs for a choice: { static, typecheck, test, e2e, docker, push, platforms }. A job waits for
 * the jobs in its `after`; steps in a job run one after another.
 */
export function plan(choice, git) {
  const ci = ['static', 'typecheck', 'test', 'e2e'].filter((id) => choice[id]);
  const docker = choice.docker || choice.push;
  const platforms = choice.platforms?.length ? choice.platforms : PLATFORMS;
  const pnpm = (...args) => ({ name: `pnpm ${args.join(' ')}`, cmd: 'pnpm', args });
  const jobs = [];

  const setup = [
    { name: 'Node.js 22.12 or newer', check: 'node' },
    ...(ci.length ? [pnpm('install', '--frozen-lockfile')] : []),
    ...(choice.e2e
      ? [{ ...pnpm('exec', 'playwright', 'install', 'chromium'), name: 'Playwright Chromium' }]
      : []),
    ...(docker
      ? [
          // On a Mac, Docker Desktop is started when it isn't running.
          {
            name: 'Docker is running',
            cmd: 'sh',
            args: [
              '-c',
              [
                "docker info --format 'Docker {{.ServerVersion}}' 2>/dev/null && exit 0",
                '[ "$(uname)" = Darwin ] || { echo "Docker is not running: start it first."; exit 1; }',
                'echo "Starting Docker Desktop…"; open -a Docker || exit 1',
                "for i in $(seq 90); do sleep 2; docker info --format 'Docker {{.ServerVersion}}' 2>/dev/null && exit 0; done",
                'echo "Docker Desktop did not start within three minutes."; exit 1',
              ].join('\n'),
            ],
            report: (out) => /Docker [\d.]+/.exec(out)?.[0],
          },
          {
            name: `buildx builder "${BUILDER}"`,
            cmd: 'sh',
            args: [
              '-c',
              `docker buildx inspect ${BUILDER} >/dev/null 2>&1 || docker buildx create --name ${BUILDER} --driver docker-container`,
            ],
          },
        ]
      : []),
    ...(choice.push ? [{ name: 'Signed in to ghcr.io', check: 'ghcr' }] : []),
  ];
  jobs.push({ id: 'setup', name: 'Set up', after: [], steps: setup });

  if (choice.static)
    jobs.push({
      id: 'static',
      name: 'Format, docs, lint',
      after: ['setup'],
      steps: [pnpm('format:check'), pnpm('docs:check'), pnpm('lint')],
    });
  if (choice.typecheck)
    jobs.push({ id: 'typecheck', name: 'Typecheck', after: ['setup'], steps: [pnpm('typecheck')] });
  if (choice.test) jobs.push({ id: 'test', name: 'Unit tests', after: ['setup'], steps: [pnpm('test')] });
  // The build rewrites dist/ and the extension downloads, which the format check walks through.
  if (choice.e2e)
    jobs.push({
      id: 'e2e',
      name: 'Build, e2e',
      after: ['setup', ...(choice.static ? ['static'] : [])],
      // Playwright starts its own server on port 3100; another e2e run there would fail this one.
      steps: [pnpm('build'), { name: 'Port 3100 is free', check: 'port' }, pnpm('e2e')],
    });

  if (docker) {
    const buildArgs = [
      '--build-arg',
      `GAPLINE_BRANCH=${git.branch}`,
      '--build-arg',
      `GAPLINE_COMMIT=${git.sha}`,
    ];
    const steps = [];
    for (const arch of platforms)
      steps.push({
        name: `Build linux/${arch}`,
        cmd: 'docker',
        args: [
          'buildx',
          'build',
          '--builder',
          BUILDER,
          '--platform',
          `linux/${arch}`,
          '--load',
          '-t',
          `gapline:smoke-${arch}`,
          ...buildArgs,
          '.',
        ],
      });
    for (const arch of platforms) {
      steps.push({
        name: `Smoke test ${arch}`,
        cmd: 'docker',
        args: [
          'run',
          '--rm',
          '--platform',
          `linux/${arch}`,
          '--entrypoint',
          'node',
          `gapline:smoke-${arch}`,
          '-e',
          smokeScript(arch),
        ],
      });
      steps.push({
        name: `Image size ${arch}`,
        cmd: 'docker',
        args: ['image', 'inspect', `gapline:smoke-${arch}`, '--format', `${arch}: {{.Size}} bytes`],
        report: (out) => {
          const bytes = Number(/(\d+) bytes/.exec(out)?.[1]);
          return bytes ? `${(bytes / 1e6).toFixed(0)} MB` : undefined;
        },
      });
    }
    if (choice.push) {
      const tags = imageTags(git);
      steps.push({
        name: `Push ${tags.map((t) => t.slice(IMAGE.length + 1)).join(', ')}`,
        // The tags change with each commit; the time to compare with doesn't.
        key: 'push',
        cmd: 'docker',
        args: [
          'buildx',
          'build',
          '--builder',
          BUILDER,
          '--platform',
          platforms.map((a) => `linux/${a}`).join(','),
          '--push',
          ...tags.flatMap((t) => ['-t', t]),
          '--label',
          'org.opencontainers.image.source=https://github.com/SandwichFox/gapline',
          '--label',
          `org.opencontainers.image.revision=${git.sha}`,
          '--label',
          `org.opencontainers.image.created=${new Date().toISOString()}`,
          ...buildArgs,
          '.',
        ],
      });
    }
    // A broken build is not pushed: the image waits for the checks that were picked.
    jobs.push({
      id: 'docker',
      name: choice.push ? 'Docker image, push' : 'Docker image',
      after: ['setup', ...ci],
      steps,
    });
  }
  return jobs;
}

// ─── Text on screen ─────────────────────────────────────────────────────────────────────────────

const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const esc = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const c = {
  bold: esc('1'),
  dim: esc('2'),
  red: esc('31'),
  green: esc('32'),
  yellow: esc('33'),
  blue: esc('34'),
  magenta: esc('35'),
  cyan: esc('36'),
  gray: esc('90'),
  accent: esc('38;5;160'),
  inverse: esc('7'),
};
const SPIN = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07/g;
export const stripAnsi = (s) => s.replace(ANSI, '');

/** Cuts text (without colour codes) to a width, with an ellipsis. */
export function fit(text, width) {
  const chars = [...text];
  return chars.length <= width ? text : `${chars.slice(0, Math.max(0, width - 1)).join('')}…`;
}

export function duration(ms) {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Compared with the last run: faster (good), slower (bad), or about the same (nothing). */
export function compare(ms, previous) {
  if (!previous || ms === undefined) return undefined;
  const diff = ms - previous;
  if (Math.abs(diff) < 1000 || Math.abs(diff) < previous * 0.05) return undefined;
  return { text: `${diff < 0 ? '−' : '+'}${duration(Math.abs(diff))}`, faster: diff < 0 };
}

/** A bar for how far a job has got, measured by how long it took the last time. */
export function progress(elapsed, expected, width = 10) {
  const share = Math.min(1, elapsed / expected);
  const full = Math.min(width, Math.round(share * width));
  return { full, empty: width - full, over: elapsed > expected };
}

/** What to run again: the jobs that failed or were skipped, with the same platforms and push. */
export function retryChoice(choice, jobs) {
  const again = new Set(jobs.filter((j) => j.status === 'fail' || j.status === 'skip').map((j) => j.id));
  const next = { platforms: choice.platforms };
  for (const k of ['static', 'typecheck', 'test', 'e2e']) next[k] = Boolean(choice[k]) && again.has(k);
  const docker = Boolean(choice.docker || choice.push) && again.has('docker');
  next.docker = docker;
  next.push = Boolean(choice.push) && docker;
  return next;
}

/** The time key of a step in the timings file. */
const stepKey = (job, step) => `${job.id}:${step.key ?? step.name}`;
const TIMINGS = path.join(ROOT, '.actions', 'timings.json');

function loadTimings() {
  try {
    return JSON.parse(readFileSync(TIMINGS, 'utf8'));
  } catch {
    return {};
  }
}

/** Keeps the times of what passed, for the next run to compare with. */
function saveTimings(jobs, previous) {
  const next = { ...previous };
  for (const job of jobs) {
    if (job.status === 'ok') next[job.id] = job.ms;
    for (const s of job.steps) if (s.status === 'ok') next[stepKey(job, s)] = s.ms;
  }
  try {
    mkdirSync(path.dirname(TIMINGS), { recursive: true });
    writeFileSync(TIMINGS, JSON.stringify(next, null, 2));
  } catch {
    // only a convenience
  }
}

/** A notification on a Mac, with a sound: done, or what failed. */
function notify(text, ok) {
  if (process.platform !== 'darwin') return;
  const quote = (t) => `"${t.replace(/["\\]/g, '\\$&')}"`;
  const script = `display notification ${quote(text)} with title "Gapline actions" sound name ${ok ? '"Glass"' : '"Basso"'}`;
  try {
    spawn('osascript', ['-e', script], { stdio: 'ignore', detached: true }).unref();
  } catch {
    // no notification then
  }
}

/** Waits for one key in raw mode; resolves with it. */
function readKey() {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.once('data', (buf) => {
      stdin.setRawMode(false);
      stdin.pause();
      // eslint-disable-next-line no-control-regex
      resolve(buf.toString().match(/\x1b\[[A-D]|[\s\S]/)?.[0] ?? '');
    });
  });
}

function icon(status, frame) {
  return {
    pending: c.gray('○'),
    running: c.cyan(SPIN[frame % SPIN.length]),
    ok: c.green('✓'),
    fail: c.red('✗'),
    skip: c.gray('–'),
  }[status];
}

/** Redraws a block of lines in place, below what the terminal showed before. */
class Screen {
  height = 0;
  draw(lines) {
    const rows = process.stdout.rows || 40;
    const width = process.stdout.columns || 80;
    // A line wider than the terminal would wrap and throw the redraw off: those lose their colours.
    const shown = lines
      .slice(0, Math.max(5, rows - 1))
      .map((l) => (stripAnsi(l).length > width ? fit(stripAnsi(l), width) : l));
    let out = this.height ? `\x1b[${this.height}F\x1b[0J` : '';
    out += shown.join('\n') + '\n';
    process.stdout.write(out);
    this.height = shown.length;
  }
  /** Leaves what's drawn on screen; the next draw starts below it. */
  keep() {
    this.height = 0;
  }
}

const cursor = {
  hide: () => tty && process.stdout.write('\x1b[?25l'),
  show: () => tty && process.stdout.write('\x1b[?25h'),
};

function header(git, extra = '') {
  const width = process.stdout.columns || 80;
  const where = `${git.branch} @ ${git.sha.slice(0, 7)}${git.dirty ? c.yellow(' (uncommitted changes)') : ''}`;
  return [
    '',
    ` ${c.accent('▰▰')} ${c.bold('Gapline actions')}  ${c.gray(where)}${extra ? `  ${extra}` : ''}`,
    c.gray(` ${'─'.repeat(Math.min(width - 2, 78))}`),
  ];
}

// ─── The menu ───────────────────────────────────────────────────────────────────────────────────

const ITEMS = [
  { key: 'static', label: 'Format, docs, lint', group: 'CI', hint: 'pnpm format:check, docs:check, lint' },
  { key: 'typecheck', label: 'Typecheck', group: 'CI', hint: 'pnpm typecheck' },
  { key: 'test', label: 'Unit tests', group: 'CI', hint: 'pnpm test' },
  { key: 'e2e', label: 'Build, e2e', group: 'CI', hint: 'pnpm build, pnpm e2e (Playwright)' },
  { key: 'docker', label: 'Docker image', group: 'Docker', hint: 'build and smoke test' },
  {
    key: 'amd64',
    label: 'linux/amd64',
    group: 'Docker',
    hint: 'emulated on Apple silicon: slower',
    platform: true,
  },
  { key: 'arm64', label: 'linux/arm64', group: 'Docker', hint: '', platform: true },
  { key: 'push', label: 'Push to ghcr.io', group: 'Docker', hint: '' },
];

function menu(git, initial) {
  const sel = { ...initial };
  let at = 0;
  let note = '';
  const screen = new Screen();
  const tags = imageTags(git).map((t) => t.slice(IMAGE.length + 1));
  const render = () => {
    const lines = [...header(git), ''];
    let group = '';
    ITEMS.forEach((item, i) => {
      if (item.group !== group) {
        group = item.group;
        lines.push(`   ${c.bold(c.magenta(group))}`);
      }
      const on = sel[item.key];
      const dimmed = (item.platform || item.key === 'push') && !sel.docker && !sel.push;
      const box = on ? c.green('◉') : c.gray('○');
      const indent = item.platform ? '    ' : '  ';
      let label = `${box} ${item.label.padEnd(item.platform ? 18 : 20)}`;
      label =
        i === at ? c.inverse(` ${stripAnsi(label)} `) : ` ${dimmed ? c.gray(stripAnsi(label)) : label} `;
      const hint = item.key === 'push' ? `as ${tags.join(', ')}` : item.hint;
      lines.push(` ${i === at ? c.cyan('›') : ' '}${indent}${label} ${c.gray(hint)}`);
    });
    lines.push('');
    if (sel.push && git.dirty)
      lines.push(c.yellow('   ! Uncommitted changes would go into the pushed image: commit them first.'));
    if (note) lines.push(`   ${note}`);
    lines.push(c.gray('   ↑↓ move   space pick   a all CI   enter run   q quit'));
    screen.draw(lines);
  };
  return new Promise((resolve) => {
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    cursor.hide();
    render();
    const done = (value) => {
      stdin.off('data', onKey);
      stdin.setRawMode(false);
      stdin.pause();
      screen.keep();
      resolve(value);
    };
    // Keys typed quickly (or pasted) arrive together.
    const onKey = (buf) => {
      // eslint-disable-next-line no-control-regex
      for (const k of buf.toString().match(/\x1b\[[A-D]|[\s\S]/g) ?? []) if (key(k)) return;
      render();
    };
    /** Handles one key; true when the menu is done. */
    const key = (k) => {
      note = '';
      if (k === '\x03' || k === 'q' || k === '\x1b') {
        done(undefined);
        return true;
      }
      if (k === '\x1b[A' || k === 'k') at = (at + ITEMS.length - 1) % ITEMS.length;
      else if (k === '\x1b[B' || k === 'j') at = (at + 1) % ITEMS.length;
      else if (k === ' ') {
        const item = ITEMS[at].key;
        sel[item] = !sel[item];
        if (item === 'push' && sel.push) sel.docker = true;
        if (item === 'docker' && !sel.docker) sel.push = false;
        if (ITEMS[at].platform && !sel.amd64 && !sel.arm64) sel[item] = true;
      } else if (k === 'a') {
        const all = ['static', 'typecheck', 'test', 'e2e'].every((x) => sel[x]);
        for (const x of ['static', 'typecheck', 'test', 'e2e']) sel[x] = !all;
      } else if (k === '\r') {
        const picked = ITEMS.some((i) => !i.platform && sel[i.key]);
        if (!picked) note = c.yellow('Pick something to run first.');
        else if (sel.push && git.dirty) note = c.red('Commit your changes before pushing an image.');
        else {
          done(sel);
          return true;
        }
      }
      return false;
    };
    stdin.on('data', onKey);
  });
}

// ─── Running ────────────────────────────────────────────────────────────────────────────────────

/** Runs a step's command; its output goes to the log and the step's last lines. */
function runCommand(step, log, children) {
  return new Promise((resolve) => {
    const child = spawn(step.cmd, step.args, {
      cwd: ROOT,
      env: { ...process.env, FORCE_COLOR: '0', ...step.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    children.add(child);
    let partial = '';
    let all = '';
    const take = (chunk) => {
      const text = chunk.toString();
      log.write(text);
      all = (all + text).slice(-200_000);
      const parts = (partial + text).replace(/\r(?!\n)/g, '\n').split('\n');
      partial = parts.pop() ?? '';
      for (const line of parts) {
        const clean = stripAnsi(line).trimEnd();
        if (clean) step.tail.push(clean);
      }
      if (partial.trim()) step.current = stripAnsi(partial).trimEnd();
      if (step.tail.length > 200) step.tail.splice(0, step.tail.length - 200);
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('error', (err) => {
      take(`${err.message}\n`);
      children.delete(child);
      resolve({ ok: false, out: all });
    });
    child.on('close', (code) => {
      if (partial.trim()) step.tail.push(stripAnsi(partial).trimEnd());
      step.current = undefined;
      children.delete(child);
      resolve({ ok: code === 0, out: all });
    });
  });
}

/** Checks that need no command of their own. */
function runCheck(step) {
  if (step.check === 'node') {
    const [major, minor] = process.versions.node.split('.').map(Number);
    const ok = major > 22 || (major === 22 && minor >= 12);
    step.tail.push(`Node.js ${process.versions.node}`);
    step.result = process.versions.node;
    return { ok };
  }
  if (step.check === 'port') {
    const busy = spawnSync('lsof', ['-nP', '-tiTCP:3100', '-sTCP:LISTEN'], {
      encoding: 'utf8',
    }).stdout?.trim();
    if (busy)
      step.tail.push(
        `Port 3100 is in use (process ${busy.split('\n').join(', ')}): another e2e run or server.`,
        'Wait for it to finish or stop it, then run this again.',
      );
    return { ok: !busy };
  }
  if (step.check === 'ghcr') {
    try {
      const config = JSON.parse(readFileSync(path.join(os.homedir(), '.docker', 'config.json'), 'utf8'));
      const ok = Boolean(config.auths?.['ghcr.io'] || config.credHelpers?.['ghcr.io']);
      if (!ok)
        step.tail.push('Not signed in. With a token that has write:packages:', '  docker login ghcr.io');
      return { ok };
    } catch {
      step.tail.push('No ~/.docker/config.json. Sign in with: docker login ghcr.io');
      return { ok: false };
    }
  }
  return { ok: false };
}

const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

async function run(jobs, git, { interactive }) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const logDir = path.join(ROOT, '.actions', stamp);
  mkdirSync(logDir, { recursive: true });
  const started = Date.now();
  const children = new Set();
  let cancelled = false;
  for (const job of jobs) {
    job.status = 'pending';
    job.steps.forEach((s, i) => {
      s.status = 'pending';
      s.tail = [];
      s.log = path.join(logDir, `${job.id}-${i + 1}-${slug(s.name)}.log`);
    });
  }
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const timings = loadTimings();
  let lastOutput;
  /** The time, and how it compares with the last run's. */
  const timeText = (ms, previous, running) => {
    if (ms === undefined) return previous ? c.gray(`~${duration(previous)}`) : '';
    if (running && previous) {
      const bar = progress(ms, previous);
      const fill = bar.over ? c.yellow : c.cyan;
      return `${fill('▰'.repeat(bar.full))}${c.gray('▱'.repeat(bar.empty))} ${duration(ms)}${c.gray(` / ~${duration(previous)}`)}`;
    }
    const d = running ? undefined : compare(ms, previous);
    return `${c.gray(duration(ms))}${d ? ` ${(d.faster ? c.green : c.red)(d.text)}` : ''}`;
  };

  const screen = new Screen();
  let frame = 0;
  const render = () => {
    const width = process.stdout.columns || 80;
    const rows = process.stdout.rows || 40;
    const lines = [...header(git, c.gray(duration(Date.now() - started))), ''];
    for (const job of jobs) {
      const time = job.ms !== undefined ? job.ms : job.start ? Date.now() - job.start : undefined;
      const right = job.status === 'skip' ? '' : timeText(time, timings[job.id], job.status === 'running');
      const name =
        job.status === 'running' ? c.bold(job.name) : job.status === 'pending' ? c.gray(job.name) : job.name;
      lines.push(
        ` ${icon(job.status, frame)} ${name}${' '.repeat(Math.max(1, 46 - job.name.length))}${right}`,
      );
      // Steps of jobs that run or failed; finished ones fold into their line.
      if (job.status === 'running' || job.status === 'fail')
        for (const s of job.steps) {
          const t = s.ms !== undefined ? s.ms : s.start ? Date.now() - s.start : undefined;
          const info = s.result ? c.gray(` ${s.result}`) : '';
          const label = fit(s.name, Math.max(10, width - 24));
          lines.push(
            `     ${icon(s.status, frame)} ${s.status === 'pending' ? c.gray(label) : label}${info}${' '.repeat(Math.max(1, 42 - label.length - stripAnsi(info).length))}${s.status === 'skip' ? '' : timeText(t, timings[stepKey(job, s)], s.status === 'running')}`,
          );
        }
    }
    // The last lines of what is running now (or ran last).
    const step = lastOutput;
    if (step && step.tail.length + (step.current ? 1 : 0) > 0) {
      const room = Math.max(3, Math.min(10, rows - lines.length - 4));
      const tail = [...step.tail, ...(step.current ? [step.current] : [])].slice(-room);
      const w = Math.min(width - 4, 100);
      const title = ` ${fit(step.name, w - 6)} `;
      lines.push('');
      lines.push(c.gray(` ┌─${title}${'─'.repeat(Math.max(0, w - title.length - 2))}`));
      for (const l of tail) lines.push(`${c.gray(' │ ')}${c.dim(fit(l, w - 3))}`);
      lines.push(c.gray(` └${'─'.repeat(w - 1)}`));
    }
    screen.draw(lines);
    frame++;
  };
  const ticker = interactive ? setInterval(render, 90) : undefined;
  const say = (s) => !interactive && console.log(s);

  const stopAll = () => {
    cancelled = true;
    for (const child of children)
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        // already gone
      }
  };
  process.on('SIGINT', stopAll);
  process.on('SIGTERM', stopAll);

  const runJob = async (job) => {
    job.status = 'running';
    job.start = Date.now();
    say(`\n${c.bold(`▶ ${job.name}`)}`);
    for (const step of job.steps) {
      if (cancelled || job.status === 'fail') {
        step.status = 'skip';
        continue;
      }
      step.status = 'running';
      step.start = Date.now();
      lastOutput = step;
      const log = createWriteStream(step.log);
      log.write(`$ ${step.check ? `(check: ${step.check})` : [step.cmd, ...step.args].join(' ')}\n\n`);
      const result = step.check ? runCheck(step) : await runCommand(step, log, children);
      for (const l of step.check ? step.tail : []) log.write(`${l}\n`);
      log.end();
      step.ms = Date.now() - step.start;
      if (result.ok && step.report) step.result = step.report(result.out);
      step.status = result.ok && !cancelled ? 'ok' : 'fail';
      say(
        `  ${icon(step.status, 0)} ${step.name}${step.result ? ` ${c.gray(step.result)}` : ''}  ${c.gray(duration(step.ms))}`,
      );
      if (step.status === 'fail') {
        job.status = 'fail';
        job.failed = step;
        if (!interactive) for (const l of step.tail.slice(-30)) console.log(c.gray(`    │ ${l}`));
      }
    }
    job.ms = Date.now() - job.start;
    if (job.status !== 'fail') job.status = cancelled ? 'skip' : 'ok';
  };

  // Each job starts when the jobs it waits for are done; one failed, and those waiting are skipped.
  await new Promise((resolve) => {
    const pump = () => {
      for (const job of jobs) {
        if (job.status !== 'pending') continue;
        const deps = job.after.map((id) => byId.get(id)).filter(Boolean);
        if (cancelled || deps.some((d) => d.status === 'fail' || d.status === 'skip')) {
          job.status = 'skip';
          job.steps.forEach((s) => (s.status = 'skip'));
          continue;
        }
        if (deps.every((d) => d.status === 'ok')) void runJob(job).then(pump);
      }
      if (jobs.every((j) => !['pending', 'running'].includes(j.status))) resolve();
    };
    pump();
  });

  clearInterval(ticker);
  process.off('SIGINT', stopAll);
  process.off('SIGTERM', stopAll);
  if (interactive) {
    lastOutput = undefined;
    render();
    screen.keep();
  }

  const failed = jobs.filter((j) => j.status === 'fail');
  const elapsed = Date.now() - started;
  const total = duration(elapsed);
  if (!cancelled) saveTimings(jobs, timings);
  // Only for runs long enough to have looked away.
  if (!cancelled && elapsed > 20_000)
    notify(
      failed.length
        ? `Failed: ${failed.map((j) => `${j.name} › ${j.failed.name}`).join(', ')}`
        : `All ${jobs.length} jobs passed in ${total}.`,
      !failed.length,
    );
  console.log('');
  for (const job of failed) {
    const step = job.failed;
    console.log(` ${c.red('✗')} ${c.bold(job.name)} › ${step.name}`);
    for (const l of step.tail.slice(-25)) console.log(c.gray(`   │ ${l}`));
    console.log(c.gray(`   └ full log: ${path.relative(process.cwd(), step.log)}`));
    console.log('');
  }
  if (cancelled) console.log(` ${c.yellow('■')} Cancelled after ${total}.`);
  else if (failed.length)
    console.log(` ${c.red('■')} ${failed.length} of ${jobs.length} jobs failed in ${total}.`);
  else console.log(` ${c.green('■')} All ${jobs.length} jobs passed in ${total}.`);
  console.log(c.gray(`   Logs: ${path.relative(process.cwd(), logDir)}/`));
  console.log('');
  return { code: failed.length || cancelled ? 1 : 0, jobs, failed, cancelled };
}

/**
 * After a failed run: pick a failed step and open its log in a pager (Enter), run the failed
 * jobs again (r) or stop (q). Resolves with 'retry' or 'quit'.
 */
async function afterRun(failed) {
  const steps = failed.map((job) => ({ job, step: job.failed }));
  let at = 0;
  const screen = new Screen();
  for (;;) {
    const lines = steps.map(
      ({ job, step }, i) =>
        ` ${i === at ? c.cyan('›') : ' '} ${i === at ? c.inverse(` ✗ ${job.name} › ${step.name} `) : ` ${c.red('✗')} ${job.name} › ${step.name} `}`,
    );
    lines.push(c.gray('   ↑↓ pick   enter open log   r run the failed jobs again   q quit'));
    cursor.hide();
    screen.draw(lines);
    const k = await readKey();
    if (k === '\x1b[A' || k === 'k') at = (at + steps.length - 1) % steps.length;
    else if (k === '\x1b[B' || k === 'j') at = (at + 1) % steps.length;
    else if (k === 'r') {
      screen.keep();
      return 'retry';
    } else if (k === '\r') {
      // The pager takes the screen; the list comes back below it.
      cursor.show();
      spawnSync(
        process.env.PAGER || 'less',
        process.env.PAGER ? [steps[at].step.log] : ['-R', '+G', steps[at].step.log],
        {
          stdio: 'inherit',
        },
      );
      screen.keep();
    } else if (k === 'q' || k === '\x03' || k === '\x1b') {
      screen.keep();
      return 'quit';
    }
  }
}

/** Asks before pushing, with the tags it replaces: push, build without pushing, or stop. */
async function confirmPush(git) {
  const tags = imageTags(git).map((t) => t.slice(IMAGE.length + 1));
  const lines = [
    '',
    ` ${c.yellow('?')} ${c.bold('Push to ghcr.io')} as ${tags.map((t) => c.cyan(t)).join(', ')}`,
    ...(tags.includes('latest')
      ? [c.gray('   latest replaces the image every server with :latest pulls next.')]
      : []),
    c.gray('   It is pushed only after the checks pass.  y push   n build only   q quit'),
  ];
  const screen = new Screen();
  screen.draw(lines);
  for (;;) {
    const k = (await readKey()).toLowerCase();
    const answer = k === 'y' ? 'push' : k === 'n' ? 'build' : ['q', '\x03', '\x1b'].includes(k) ? 'quit' : '';
    if (answer) {
      screen.keep();
      return answer;
    }
  }
}

// ─── Start ──────────────────────────────────────────────────────────────────────────────────────

function gitInfo() {
  const git = (...args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' }).stdout?.trim() ?? '';
  return {
    branch: git('rev-parse', '--abbrev-ref', 'HEAD') || 'unknown',
    sha: git('rev-parse', 'HEAD') || '0000000',
    tag: git('tag', '--points-at', 'HEAD', '--list', 'v*').split('\n')[0] || undefined,
    dirty: Boolean(git('status', '--porcelain')),
  };
}

export function parseArgs(argv) {
  const opts = { choice: {}, plain: false, help: false, allowDirty: false, yes: false, picked: false };
  for (const arg of argv) {
    const [flag, value] = arg.split('=');
    if (flag === '--ci') Object.assign(opts.choice, { static: true, typecheck: true, test: true, e2e: true });
    else if (['--static', '--typecheck', '--test', '--e2e', '--docker', '--push'].includes(flag))
      opts.choice[flag.slice(2)] = true;
    else if (flag === '--platform')
      opts.choice.platforms = (value ?? '').split(',').filter((p) => PLATFORMS.includes(p));
    else if (flag === '--plain') opts.plain = true;
    else if (flag === '--allow-dirty') opts.allowDirty = true;
    else if (flag === '--yes' || flag === '-y') opts.yes = true;
    else if (flag === '--help' || flag === '-h') opts.help = true;
    else throw new Error(`unknown option ${arg} (see --help)`);
  }
  opts.picked = ['static', 'typecheck', 'test', 'e2e', 'docker', 'push'].some((k) => opts.choice[k]);
  return opts;
}

const HELP = `Runs the GitHub workflows' jobs on this computer.

  pnpm actions                     pick in a menu (in a terminal)
  pnpm actions --ci                format, docs, lint, typecheck, unit tests, build and e2e
  pnpm actions --static --test     only some: --static --typecheck --test --e2e
  pnpm actions --docker            the Docker image for amd64 and arm64, with its smoke test
  pnpm actions --ci --docker --push
                                   all checks, then the image pushed to ${IMAGE}
  --platform=arm64                 only these platforms (amd64,arm64)
  --plain                          no live screen: one line per step (also when not in a terminal)
  --allow-dirty                    push even with uncommitted changes
  --yes, -y                        push without asking first

Pushing needs \`docker login ghcr.io\` with a token that has write:packages. The image is tagged
like the workflow does: sha-<commit>, latest on main, and the version on a v* tag.
Logs of every step are in .actions/, and the times of the last run in .actions/timings.json.
After a failed run in a terminal: Enter opens a failed step's log, r runs the failed jobs again.`;

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    return 2;
  }
  if (opts.help) {
    console.log(HELP);
    return 0;
  }
  const git = gitInfo();
  const interactive = tty && !opts.plain && process.stdin.isTTY;
  let choice = opts.choice;
  if (!opts.picked) {
    if (!interactive) {
      console.log(HELP);
      return 2;
    }
    const picked = await menu(git, {
      static: true,
      typecheck: true,
      test: true,
      e2e: true,
      docker: false,
      push: false,
      amd64: true,
      arm64: true,
    });
    cursor.show();
    if (!picked) return 0;
    choice = { ...picked, platforms: PLATFORMS.filter((p) => picked[p]) };
  }
  if (choice.push && git.dirty && !opts.allowDirty) {
    console.error(
      'Uncommitted changes would go into the pushed image: commit them first (or --allow-dirty).',
    );
    return 1;
  }
  if (!existsSync(path.join(ROOT, 'package.json'))) return 1;
  if (choice.push && interactive && !opts.yes) {
    const answer = await confirmPush(git);
    if (answer === 'quit') return 0;
    if (answer === 'build') choice = { ...choice, push: false, docker: true };
  }
  try {
    for (;;) {
      if (interactive) cursor.hide();
      const result = await run(plan(choice, git), git, { interactive });
      cursor.show();
      if (!interactive || result.cancelled || !result.failed.length) return result.code;
      if ((await afterRun(result.failed)) !== 'retry') return result.code;
      choice = retryChoice(choice, result.jobs);
    }
  } finally {
    cursor.show();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.on('exit', () => cursor.show());
  main().then(
    (code) => process.exit(code),
    (err) => {
      cursor.show();
      console.error(err);
      process.exit(1);
    },
  );
}
