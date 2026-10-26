import { describe, expect, it } from 'vitest';
import { decodeJwt, extractToken, tokenStatus } from './token';

const payload = { exp: 2_000_000_000, SubscribedProduct: 'F1 TV Access', SubscriptionStatus: 'active' };
const jwt = `eyJhbGciOiJSUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.c2ln`;

describe('F1 TV token', () => {
  it('accepts the raw JWT and the login-session cookie in its usual forms', () => {
    const cookie = JSON.stringify({ data: { subscriptionStatus: 'active', subscriptionToken: jwt } });
    expect(extractToken(jwt)).toBe(jwt);
    expect(extractToken(cookie)).toBe(jwt);
    expect(extractToken(encodeURIComponent(cookie))).toBe(jwt);
    expect(extractToken(`login-session=${encodeURIComponent(cookie)}`)).toBe(jwt);
    expect(extractToken('nonsense')).toBeUndefined();
  });

  it('reports expiry and product without exposing the token', () => {
    const status = tokenStatus(jwt, 'env', 1_000_000_000_000);
    expect(status).toEqual({
      present: true,
      valid: true,
      expiresAt: 2_000_000_000_000,
      product: 'F1 TV Access',
      subscriptionStatus: 'active',
      source: 'env',
    });
    expect(JSON.stringify(status)).not.toContain(jwt);
    expect(tokenStatus(jwt, 'env', 3_000_000_000_000).valid).toBe(false);
  });

  it('decodes base64url payloads with UTF-8 and without padding', () => {
    const claims = { exp: 2_000_000_000, FirstName: 'Jürgen', SubscribedProduct: 'F1 TV Access Monthly' };
    for (const extra of ['', 'a', 'ab']) {
      const body = Buffer.from(JSON.stringify({ ...claims, x: extra })).toString('base64url');
      expect(decodeJwt(`e30.${body}.`)).toMatchObject(claims);
    }
    expect(decodeJwt('e30.%%%.x')).toBeUndefined();
  });
});
