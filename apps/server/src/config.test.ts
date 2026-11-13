import { describe, expect, it } from 'vitest';
import { loadConfig, parseTrustProxy } from './config';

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

describe('TRUST_PROXY', () => {
  it('trusts forwarded headers by default', () => {
    expect(loadConfig({}).trustProxy).toBe(true);
    expect(parseTrustProxy('')).toBe(true);
    expect(parseTrustProxy('on')).toBe(true);
  });

  it('turns trust off or limits it to addresses', () => {
    expect(parseTrustProxy('false')).toBe(false);
    expect(parseTrustProxy('172.16.0.0/12, 10.0.0.1')).toEqual(['172.16.0.0/12', '10.0.0.1']);
    expect(parseTrustProxy('::1,fd00::/8')).toEqual(['::1', 'fd00::/8']);
    expect(parseTrustProxy('loopback,uniquelocal')).toEqual(['loopback', 'uniquelocal']);
  });

  it('refuses anything else', () => {
    expect(() => parseTrustProxy('traefik')).toThrow(/TRUST_PROXY/);
    expect(() => parseTrustProxy('1')).toThrow(/TRUST_PROXY/);
  });
});
