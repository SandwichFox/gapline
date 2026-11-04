import { execFileSync } from 'node:child_process';

/** Which build is running: the version, and the git branch and commit it was built from. */
export interface BuildInfo {
  version: string | null;
  branch: string | null;
  /** The full commit hash. */
  commit: string | null;
}

/** Replaced by `build.mjs` with the values at build time; absent when running from source. */
declare const __BUILD_INFO__: BuildInfo | undefined;

function git(...args: string[]): string | null {
  try {
    return (
      execFileSync('git', args, { stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000 })
        .toString()
        .trim() || null
    );
  } catch {
    return null;
  }
}

/** Blank values count as unknown, so a Docker build without build args reports nothing. */
export function cleanBuildInfo(info: Partial<BuildInfo>): BuildInfo {
  const clean = (v: string | null | undefined) => v?.trim() || null;
  return { version: clean(info.version), branch: clean(info.branch), commit: clean(info.commit) };
}

export function readBuildInfo(): BuildInfo {
  if (typeof __BUILD_INFO__ !== 'undefined') return cleanBuildInfo(__BUILD_INFO__);
  return cleanBuildInfo({
    version: process.env.npm_package_version,
    branch: git('rev-parse', '--abbrev-ref', 'HEAD'),
    commit: git('rev-parse', 'HEAD'),
  });
}
