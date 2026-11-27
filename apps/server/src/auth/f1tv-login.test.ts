import { describe, expect, it, vi } from 'vitest';
import { AutoSignIn, F1_SIGN_IN, SIGN_IN_BEFORE, signIn } from './f1tv-login';
import type { TokenStatus } from './f1tv-token';
import { tokenStatus } from './f1tv-token';

const HOUR = 3600_000;
const NOW = 1_900_000_000_000;
const jwt = (expiresAt: number) =>
  `e30.${Buffer.from(JSON.stringify({ exp: expiresAt / 1000 })).toString('base64url')}.c2ln`;

function answer(status: number, body?: unknown): typeof fetch {
  return vi.fn(async () => new Response(body === undefined ? 'nope' : JSON.stringify(body), { status }));
}

describe('signing in to F1 TV', () => {
  it('sends the email and password and takes the token from the answer', async () => {
    const token = jwt(NOW + 96 * HOUR);
    const f = answer(200, {
      SessionId: 's',
      data: { subscriptionStatus: 'active', subscriptionToken: token },
    });
    expect(await signIn('me@example.com', 'secret', f)).toEqual({ ok: true, token });
    const [url, init] = vi.mocked(f).mock.calls[0]!;
    expect(url).toBe(F1_SIGN_IN);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({ Login: 'me@example.com', Password: 'secret' });
    expect((init?.headers as Record<string, string>).apiKey).toBeTruthy();
  });

  it('tells a wrong password from the bot protection and other failures', async () => {
    expect(await signIn('a', 'b', answer(401, { error: 'bad' }))).toMatchObject({
      ok: false,
      problem: 'rejected',
    });
    expect(await signIn('a', 'b', answer(403))).toMatchObject({ ok: false, problem: 'blocked', status: 403 });
    expect(await signIn('a', 'b', answer(500))).toMatchObject({ ok: false, problem: 'failed' });
    expect(await signIn('a', 'b', answer(200, { data: {} }))).toMatchObject({ ok: false, problem: 'failed' });
    const offline = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    expect(await signIn('a', 'b', offline)).toEqual({ ok: false, problem: 'failed' });
  });
});

describe('the automatic sign-in', () => {
  function setup(expiresAt: number | undefined, f: typeof fetch) {
    let token = expiresAt === undefined ? undefined : jwt(expiresAt);
    let now = NOW;
    const tokens = {
      status: (): TokenStatus => tokenStatus(token, undefined, now),
      set: vi.fn(async (t: string) => {
        token = t;
        return tokenStatus(t, undefined, now);
      }),
    };
    const onToken = vi.fn();
    const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const auto = new AutoSignIn(tokens, { email: 'me@example.com', password: 'secret' }, onToken, log, {
      fetch: f,
      now: () => now,
    });
    return { auto, tokens, onToken, log, later: (ms: number) => (now += ms) };
  }
  const fresh = jwt(NOW + 96 * HOUR);
  const works = () => answer(200, { data: { subscriptionToken: fresh } });

  it('does nothing without both the email and the password', async () => {
    const f = works();
    const auto = new AutoSignIn(
      { status: () => ({ present: false, valid: false }), set: vi.fn() },
      { email: 'me' },
      vi.fn(),
      {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
      },
    );
    expect(auto.enabled).toBe(false);
    await auto.signInNow();
    expect(f).not.toHaveBeenCalled();
  });

  it('waits while the token has more than two days left', async () => {
    const f = works();
    const { auto, tokens } = setup(NOW + 72 * HOUR, f);
    expect(auto.status().nextAt).toBe(NOW + 72 * HOUR - SIGN_IN_BEFORE);
    await auto.tick();
    expect(f).not.toHaveBeenCalled();
    expect(tokens.set).not.toHaveBeenCalled();
  });

  it('signs in when the token runs out within two days and passes the new one on', async () => {
    const f = works();
    const { auto, tokens, onToken } = setup(NOW + 40 * HOUR, f);
    await auto.tick();
    expect(tokens.set).toHaveBeenCalledWith(fresh);
    expect(onToken).toHaveBeenCalledOnce();
    expect(auto.status()).toMatchObject({ enabled: true, last: 'ok', lastAt: NOW });
    await auto.tick();
    expect(f).toHaveBeenCalledOnce();
  });

  it('signs in without any token', async () => {
    const f = works();
    const { auto, tokens } = setup(undefined, f);
    await auto.tick();
    expect(tokens.set).toHaveBeenCalledWith(fresh);
  });

  it('tries again six hours after the bot protection turned it away', async () => {
    const f = answer(403);
    const { auto, later } = setup(NOW + 10 * HOUR, f);
    await auto.tick();
    expect(auto.status()).toMatchObject({ last: 'blocked', nextAt: NOW + 6 * HOUR });
    later(5 * HOUR);
    await auto.tick();
    expect(f).toHaveBeenCalledOnce();
    later(HOUR);
    await auto.tick();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('stops after F1 rejected the email or password, until asked again', async () => {
    const f = answer(401);
    const { auto, log, later } = setup(NOW - HOUR, f);
    await auto.tick();
    expect(log.error).toHaveBeenCalled();
    expect(auto.status().nextAt).toBeUndefined();
    later(24 * HOUR);
    await auto.tick();
    expect(f).toHaveBeenCalledOnce();
    await auto.signInNow();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('signs in once when asked twice at the same time', async () => {
    const f = works();
    const { auto } = setup(NOW + 72 * HOUR, f);
    await Promise.all([auto.signInNow(), auto.signInNow()]);
    expect(f).toHaveBeenCalledOnce();
  });
});
