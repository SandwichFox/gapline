import { describe, expect, it } from 'vitest';
import { cleanBuildInfo, readBuildInfo } from './build-info';

describe('build info', () => {
  it('treats blank values as unknown', () => {
    expect(cleanBuildInfo({ version: '0.1.0', branch: '  ', commit: undefined })).toEqual({
      version: '0.1.0',
      branch: null,
      commit: null,
    });
  });

  it('reads something when running from source', () => {
    const info = readBuildInfo();
    expect(Object.keys(info).sort()).toEqual(['branch', 'commit', 'version']);
  });
});
