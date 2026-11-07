import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';

describe('Mapbox token', () => {
  it('takes a public token and none at all', () => {
    expect(loadConfig({ MAPBOX_TOKEN: ' pk.abc ' }).mapboxToken).toBe('pk.abc');
    expect(loadConfig({}).mapboxToken).toBeUndefined();
    expect(loadConfig({ MAPBOX_TOKEN: '' }).mapboxToken).toBeUndefined();
  });

  it('refuses a secret token, which browsers would get', () => {
    expect(() => loadConfig({ MAPBOX_TOKEN: 'sk.secret' })).toThrow(/public/);
  });
});
