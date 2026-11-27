import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  compare,
  fit,
  imageTags,
  IMAGE,
  parseArgs,
  plan,
  progress,
  retryChoice,
  stripAnsi,
} from './actions.mjs';

const git = { branch: 'main', sha: '216cd27abcdef0123456789', tag: undefined, dirty: false };
const names = (tags) => tags.map((t) => t.slice(IMAGE.length + 1));

test('tags the image as the Docker workflow does', () => {
  assert.deepEqual(names(imageTags(git)), ['latest', 'sha-216cd27']);
  assert.deepEqual(names(imageTags({ ...git, branch: 'testing/x' })), ['sha-216cd27']);
  assert.deepEqual(names(imageTags({ ...git, branch: 'HEAD', tag: 'v0.6.0' })), [
    'sha-216cd27',
    '0.6.0',
    '0.6',
  ]);
  assert.deepEqual(names(imageTags({ ...git, branch: 'HEAD', tag: 'v1.0.0-rc.1' })), [
    'sha-216cd27',
    '1.0.0-rc.1',
  ]);
});

test('plans the CI jobs after one install, with the build after the format check', () => {
  const jobs = plan({ static: true, typecheck: true, test: true, e2e: true }, git);
  assert.deepEqual(
    jobs.map((j) => j.id),
    ['setup', 'static', 'typecheck', 'test', 'e2e'],
  );
  const setup = jobs[0].steps.map((s) => s.name);
  assert.ok(setup.includes('pnpm install --frozen-lockfile'));
  assert.ok(setup.includes('Playwright Chromium'));
  assert.ok(!setup.some((s) => s.startsWith('Docker')));
  assert.deepEqual(jobs.find((j) => j.id === 'e2e').after, ['setup', 'static']);
  assert.deepEqual(
    jobs.find((j) => j.id === 'e2e').steps.map((s) => s.name),
    ['pnpm build', 'Port 3100 is free', 'pnpm e2e'],
  );
});

test('builds, smoke tests and pushes the image only after the picked checks', () => {
  const jobs = plan({ test: true, push: true, platforms: ['arm64'] }, git);
  const docker = jobs.find((j) => j.id === 'docker');
  assert.deepEqual(docker.after, ['setup', 'test']);
  assert.deepEqual(
    docker.steps.map((s) => s.name),
    ['Build linux/arm64', 'Smoke test arm64', 'Image size arm64', 'Push latest, sha-216cd27'],
  );
  const push = docker.steps.at(-1).args;
  assert.equal(push[push.indexOf('--platform') + 1], 'linux/arm64');
  assert.ok(push.includes(`GAPLINE_COMMIT=${git.sha}`));
  assert.ok(jobs[0].steps.some((s) => s.check === 'ghcr'));
  assert.equal(docker.steps[2].report('arm64: 512345678 bytes'), '512 MB');
});

test('reads the options', () => {
  assert.deepEqual(parseArgs(['--ci']).choice, { static: true, typecheck: true, test: true, e2e: true });
  assert.deepEqual(parseArgs(['--docker', '--platform=arm64,mips']).choice, {
    docker: true,
    platforms: ['arm64'],
  });
  assert.equal(parseArgs([]).picked, false);
  assert.throws(() => parseArgs(['--nope']));
});

test('fits lines to the screen', () => {
  assert.equal(fit('abcdef', 4), 'abc…');
  assert.equal(fit('abc', 4), 'abc');
  assert.equal(stripAnsi('\x1b[31mred\x1b[0m'), 'red');
});

test('compares a time with the last run, ignoring small differences', () => {
  assert.equal(compare(10_000, undefined), undefined);
  assert.equal(compare(10_400, 10_000), undefined);
  assert.deepEqual(compare(7_000, 10_000), { text: '−3.0s', faster: true });
  assert.deepEqual(compare(75_000, 60_000), { text: '+15.0s', faster: false });
});

test('fills the progress bar by the last run’s time', () => {
  assert.deepEqual(progress(5_000, 10_000), { full: 5, empty: 5, over: false });
  assert.deepEqual(progress(15_000, 10_000), { full: 10, empty: 0, over: true });
});

test('runs again what failed or was skipped, keeping the push', () => {
  const choice = { static: true, typecheck: true, e2e: true, push: true, platforms: ['arm64'] };
  const jobs = [
    { id: 'setup', status: 'ok' },
    { id: 'static', status: 'fail' },
    { id: 'typecheck', status: 'ok' },
    { id: 'e2e', status: 'skip' },
    { id: 'docker', status: 'skip' },
  ];
  assert.deepEqual(retryChoice(choice, jobs), {
    platforms: ['arm64'],
    static: true,
    typecheck: false,
    test: false,
    e2e: true,
    docker: true,
    push: true,
  });
  assert.equal(retryChoice({ docker: true }, [{ id: 'docker', status: 'ok' }]).docker, false);
});
