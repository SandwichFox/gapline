import { HttpsProxyAgent } from 'https-proxy-agent';
import { describe, expect, it } from 'vitest';
import { bypassesProxy, proxyAgentFor } from './http';

describe('proxy selection', () => {
  const url = new URL('wss://livetiming.formula1.com/signalrcore');

  it('matches NO_PROXY entries', () => {
    expect(bypassesProxy(url, '')).toBe(false);
    expect(bypassesProxy(url, '*')).toBe(true);
    expect(bypassesProxy(url, 'localhost, formula1.com')).toBe(true);
    expect(bypassesProxy(url, '.formula1.com')).toBe(true);
    expect(bypassesProxy(url, '*.formula1.com')).toBe(true);
    expect(bypassesProxy(url, 'LIVETIMING.formula1.com:443')).toBe(true);
    expect(bypassesProxy(url, 'livetiming.formula1.com:8080')).toBe(false);
    expect(bypassesProxy(url, 'ula1.com,127.0.0.0/8')).toBe(false);
    expect(bypassesProxy(new URL('http://[::1]:3000/'), 'localhost,::1')).toBe(true);
    expect(bypassesProxy(new URL('http://[::1]:3000/'), '[::1]:3000')).toBe(true);
    expect(bypassesProxy(new URL('http://[::1]:3000/'), '[::1]:80')).toBe(false);
  });

  it('uses HTTPS_PROXY for secure URLs unless NO_PROXY exempts them', () => {
    const agent = proxyAgentFor(url.href, { HTTPS_PROXY: 'http://proxy.local:3128' });
    expect(agent).toBeInstanceOf(HttpsProxyAgent);
    expect((agent as HttpsProxyAgent<string>).proxy.host).toBe('proxy.local:3128');
    expect(proxyAgentFor(url.href, { https_proxy: 'http://p:1', no_proxy: 'formula1.com' })).toBeUndefined();
    expect(proxyAgentFor(url.href, { HTTP_PROXY: 'http://p:1' })).toBeInstanceOf(HttpsProxyAgent);
    expect(proxyAgentFor('ws://localhost:3000/ws', { HTTPS_PROXY: 'http://p:1' })).toBeUndefined();
    expect(proxyAgentFor(url.href, {})).toBeUndefined();
  });
});
