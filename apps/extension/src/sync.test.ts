import { describe, expect, it } from 'vitest';
import { check, dashboardOrigin, renewalDue, sync, type Deps } from './sync';

const NOW = 1_800_000_000_000;
const HOUR = 3600_000;
const jwt = (expiresAt: number) =>
  `e30.${Buffer.from(JSON.stringify({ exp: expiresAt / 1000, SubscribedProduct: 'F1 TV Access' })).toString('base64url')}.c2ln`;
const cookie = (t: string) => encodeURIComponent(JSON.stringify({ data: { subscriptionToken: t } }));
const status = (expiresAt?: number) =>
  expiresAt === undefined
    ? { present: false, valid: false }
    : { present: true, valid: expiresAt > NOW, expiresAt, product: 'F1 TV Access' };

/** A dashboard holding a token that expires at `held`, recording what it was sent. */
function dashboard(held?: number, opts: { admin?: string; adminEnabled?: boolean; down?: boolean } = {}) {
  const sent: string[] = [];
  let token = held;
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (opts.down) throw new TypeError('fetch failed');
    const url = new URL(String(input));
    const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
    if (url.pathname === '/api/status')
      return json({ token: status(token), adminEnabled: opts.adminEnabled ?? true });
    const auth = new Headers(init?.headers).get('authorization');
    if (opts.adminEnabled === false) return json({ error: 'off' }, 404);
    if (auth !== `Bearer ${opts.admin ?? 'secret'}`) return json({ error: 'unauthorised' }, 401);
    if (url.pathname === '/api/admin/check') return json({ ok: true });
    const body = JSON.parse(String(init?.body)) as { token: string };
    sent.push(body.token);
    token = JSON.parse(Buffer.from(body.token.split('.')[1]!, 'base64url').toString()).exp * 1000;
    return json(status(token));
  }) as typeof fetch;
  return { fetch: f, sent };
}

const deps = (cookies: string[], f: typeof fetch): Deps => ({
  cookies: async () => cookies,
  fetch: f,
  now: () => NOW,
});
const settings = { dashboard: 'http://localhost:3000', admin: 'secret' };

describe('the extension', () => {
  it('sends the browser token when it outlives the dashboard’s', async () => {
    const d = dashboard(NOW + 2 * HOUR);
    const fresh = jwt(NOW + 96 * HOUR);
    const state = await sync(settings, deps([cookie(jwt(NOW - HOUR)), cookie(fresh)], d.fetch));
    expect(d.sent).toEqual([fresh]);
    expect(state).toMatchObject({ sentAt: NOW, dashboard: { valid: true, expiresAt: NOW + 96 * HOUR } });
    expect(state.problem).toBeUndefined();
    expect(renewalDue(state, NOW)).toBe(false);
  });

  it('sends nothing when the dashboard has the same token, and says when to sign in again', async () => {
    const d = dashboard(NOW + 2 * HOUR);
    const state = await sync(settings, deps([cookie(jwt(NOW + 2 * HOUR))], d.fetch));
    expect(d.sent).toEqual([]);
    expect(renewalDue(state, NOW)).toBe(true);
    // A day and more to go: nothing to do yet.
    const later = await sync(
      settings,
      deps([cookie(jwt(NOW + 30 * HOUR))], dashboard(NOW + 30 * HOUR).fetch),
    );
    expect(renewalDue(later, NOW)).toBe(false);
  });

  it('never sends an expired token, and asks to sign in when the dashboard has none', async () => {
    const d = dashboard();
    const state = await sync(settings, deps([cookie(jwt(NOW - HOUR))], d.fetch));
    expect(d.sent).toEqual([]);
    expect(state.browser).toMatchObject({ present: true, valid: false });
    expect(renewalDue(state, NOW)).toBe(true);
  });

  it('reports what stands in the way', async () => {
    const token = [cookie(jwt(NOW + 96 * HOUR))];
    expect((await sync({}, deps(token, dashboard().fetch))).problem).toBe('setup');
    expect((await sync(settings, deps(token, dashboard(undefined, { down: true }).fetch))).problem).toBe(
      'unreachable',
    );
    expect(
      (await sync(settings, deps(token, dashboard(undefined, { adminEnabled: false }).fetch))).problem,
    ).toBe('adminOff');
    const wrong = await sync(settings, deps(token, dashboard(undefined, { admin: 'other' }).fetch));
    expect(wrong.problem).toBe('adminWrong');
    expect(renewalDue(wrong, NOW)).toBe(false);
  });

  it('checks an address and admin token before saving them', async () => {
    const origin = 'http://localhost:3000';
    expect(await check(origin, 'secret', dashboard().fetch)).toBe('ok');
    expect(await check(origin, 'nope', dashboard().fetch)).toBe('adminWrong');
    expect(await check(origin, 'secret', dashboard(undefined, { adminEnabled: false }).fetch)).toBe(
      'adminOff',
    );
    expect(await check(origin, 'secret', dashboard(undefined, { down: true }).fetch)).toBe('unreachable');
  });

  it('reads the dashboard’s address as typed', () => {
    expect(dashboardOrigin('localhost:3000')).toBe('http://localhost:3000');
    expect(dashboardOrigin(' https://f1.example.com/settings ')).toBe('https://f1.example.com');
    expect(dashboardOrigin('ftp://example.com')).toBeUndefined();
    expect(dashboardOrigin('')).toBeUndefined();
  });
});
