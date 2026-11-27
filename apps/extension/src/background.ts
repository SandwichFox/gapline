// Watches formula1.com's login cookie and checks the dashboard every hour; sends a newer token as
// soon as there is one, and marks the toolbar icon when it's time to sign in again. With an F1 TV
// email and password saved, it signs in on formula1.com by itself then (sign-in.ts).

import { newestToken, tokenStatus } from '@gapline/core/token';
import { ext, F1_COOKIE } from './browser';
import { fillSignInForm, SIGN_IN_PAGE, SIGN_IN_TIMEOUT, signInDue, type SignInState } from './sign-in';
import { loadSettings, loadSignIn, loadSignInState, loadState, saveSignInState, saveState } from './storage';
import { renewalDue, sync, type State } from './sync';

const ALARM = 'check';

async function cookies(): Promise<string[]> {
  const all = await ext.cookies.getAll({ domain: 'formula1.com', name: F1_COOKIE });
  return all.map((c) => c.value);
}

let running: Promise<State> | undefined;
let again = false;

/** One check at a time; a change during a check runs another one after it. */
function check(): Promise<State> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let state: State;
    do {
      again = false;
      state = await sync(
        await loadSettings(),
        { cookies, fetch: (input, init) => fetch(input, init), now: Date.now },
        await loadState(),
      );
      await saveState(state);
      await badge(state);
    } while (again);
    return state;
  })().finally(() => (running = undefined));
  void running.then(async (state) => {
    if (signInDue(await loadSignIn(), state, await loadSignInState(), Date.now())) void signIn();
  });
  return running;
}

let signingIn: Promise<SignInState | undefined> | undefined;

/** Signs in on formula1.com in a background tab, one sign-in at a time. */
function signIn(): Promise<SignInState | undefined> {
  signingIn ??= (async () => {
    const credentials = await loadSignIn();
    if (!credentials) return undefined;
    const at = Date.now();
    await saveSignInState({ at });
    const before = newestExpiry(await cookies());
    // Signed out first, so F1's page shows its form instead of the session there is.
    for (const c of await ext.cookies.getAll({ domain: 'formula1.com', name: F1_COOKIE }))
      await ext.cookies
        .remove({ url: `https://${c.domain.replace(/^\./, '')}${c.path}`, name: c.name, storeId: c.storeId })
        .catch(() => undefined);
    const tab = await ext.tabs.create({ url: SIGN_IN_PAGE, active: false });
    let result: SignInState['result'] = 'failed';
    try {
      await loaded(tab.id!);
      const [filled] = await ext.scripting.executeScript({
        target: { tabId: tab.id! },
        func: fillSignInForm,
        args: [credentials.email, credentials.password],
      });
      if (filled?.result === 'noForm') result = 'noForm';
      else if (await newCookie(before)) result = 'ok';
    } catch {
      // the tab closed or the page wouldn't load
    } finally {
      await ext.tabs.remove(tab.id!).catch(() => undefined);
    }
    const state = { at, result };
    await saveSignInState(state);
    await check();
    return state;
  })().finally(() => (signingIn = undefined));
  return signingIn;
}

function newestExpiry(values: string[]): number {
  const token = newestToken(values);
  return (token && tokenStatus(token).expiresAt) || 0;
}

/** Waits for a login-session cookie newer than `before`, up to the sign-in's time limit. */
async function newCookie(before: number): Promise<boolean> {
  const until = Date.now() + SIGN_IN_TIMEOUT;
  while (Date.now() < until) {
    if (newestExpiry(await cookies()) > before) return true;
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}

function loaded(tabId: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error('timeout')), 30_000);
    const listener = (id: number, info: { status?: string }) => {
      if (id === tabId && info.status === 'complete') done();
    };
    const gone = (id: number) => {
      if (id === tabId) done(new Error('closed'));
    };
    function done(err?: Error) {
      clearTimeout(timer);
      ext.tabs.onUpdated.removeListener(listener);
      ext.tabs.onRemoved.removeListener(gone);
      if (err) reject(err);
      else resolve();
    }
    ext.tabs.onUpdated.addListener(listener);
    ext.tabs.onRemoved.addListener(gone);
    void ext.tabs.get(tabId).then((t) => {
      if (t.status === 'complete') done();
    });
  });
}

async function badge(state: State): Promise<void> {
  const attention = Boolean(state.problem) || renewalDue(state, Date.now());
  await ext.action.setBadgeBackgroundColor({ color: '#e10600' });
  await ext.action.setBadgeText({ text: attention ? '!' : '' });
  await ext.action.setTitle({
    title: ext.i18n.getMessage(
      state.problem ? `problem_${state.problem}` : attention ? 'badge_renew' : 'badge_ok',
    ),
  });
}

ext.cookies.onChanged.addListener(({ cookie, removed }) => {
  if (!removed && cookie.name === F1_COOKIE && /(^|\.)formula1\.com$/.test(cookie.domain)) void check();
});
ext.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) void check();
});
ext.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') void ext.runtime.openOptionsPage();
  void check();
});
ext.runtime.onStartup.addListener(() => void check());
ext.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) void check();
});
void ext.alarms.get(ALARM).then(async (alarm) => {
  if (!alarm) await ext.alarms.create(ALARM, { periodInMinutes: 60 });
});
ext.runtime.onMessage.addListener((message: { type?: string }, _sender, respond) => {
  if (message?.type === 'check') void check().then(respond);
  else if (message?.type === 'signIn') void signIn().then(respond);
  else return undefined;
  return true;
});
