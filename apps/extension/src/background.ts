// Watches formula1.com's login cookie and checks the dashboard every hour; sends a newer token as
// soon as there is one, and marks the toolbar icon when it's time to sign in again. With an F1 TV
// email and password saved, it signs in on formula1.com by itself then (sign-in.ts).

import { newestToken, tokenStatus } from '@gapline/core/token';
import { ext, F1_COOKIE } from './browser';
import { SIGN_IN_TIMEOUT, START_PAGE, signInDue, type SignInState, type SignInStepResult } from './sign-in';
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
    const tab = await ext.tabs.create({ url: START_PAGE, active: false });
    let result: SignInState['result'] = 'failed';
    let step: string | undefined;
    try {
      ({ result, step } = await walkSignIn(tab.id!, credentials, before, at));
    } catch {
      // the tab closed or the page wouldn't load
    } finally {
      await ext.tabs.remove(tab.id!).catch(() => undefined);
    }
    const state = { at, result, step };
    console.info('Gapline: signing in on formula1.com:', result, step ?? '');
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

/** The sign-in going on in a background tab; its pages' content script asks for what to type. */
interface Session {
  tabId: number;
  credentials: { email: string; password: string };
  at: number;
  sent: number;
  idle: number;
  last?: string;
  finish(result: 'ok' | 'noForm' | 'failed'): void;
}
let session: Session | undefined;

/**
 * Goes through F1's sign-in in the tab: the content script on each of its pages (content.ts) does
 * a step at a time (Sign In, the email, the password) and says what it did, until a login-session
 * cookie newer than `before` is there.
 */
function walkSignIn(
  tabId: number,
  credentials: { email: string; password: string },
  before: number,
  at: number,
): Promise<{ result: 'ok' | 'noForm' | 'failed'; step?: string }> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => current.finish('failed'), SIGN_IN_TIMEOUT);
    const poll = setInterval(() => {
      void cookies().then((values) => {
        if (newestExpiry(values) > before) current.finish('ok');
      });
    }, 2000);
    const gone = (id: number) => {
      if (id === tabId) current.finish('failed');
    };
    ext.tabs.onRemoved.addListener(gone);
    const current: Session = {
      tabId,
      credentials,
      at,
      sent: 0,
      idle: 0,
      finish(result) {
        if (session !== current) return;
        session = undefined;
        clearTimeout(timer);
        clearInterval(poll);
        ext.tabs.onRemoved.removeListener(gone);
        resolve({ result, step: current.last });
      },
    };
    session = current;
  });
}

/** A step the content script did in the sign-in tab. */
function stepDone(s: Session, step: SignInStepResult) {
  s.last = `${step.step} · ${step.host}`;
  console.info('Gapline: sign-in step', s.last);
  void saveSignInState({ at: s.at, step: s.last });
  if (step.step === 'sent') s.sent++;
  s.idle = step.step === 'nothing' ? s.idle + 1 : 0;
  // Nothing to do several times over: no form here (or a captcha); or the password went in once
  // and F1 still shows its form (it is sent only once, so a wrong one can't lock the account).
  if (s.idle >= 3) s.finish(s.sent ? 'failed' : 'noForm');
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
ext.runtime.onMessage.addListener(
  (message: { type?: string } & Partial<SignInStepResult>, sender, respond) => {
    if (message?.type === 'check') void check().then(respond);
    else if (message?.type === 'signIn') void signIn().then(respond);
    // From the content script on formula1.com: only the sign-in tab gets the email and password.
    else if (message?.type === 'signInPage') {
      const s = session && sender.tab?.id === session.tabId ? session : undefined;
      respond(s ? { ...s.credentials, passwordAllowed: s.sent === 0 } : null);
      return undefined;
    } else if (message?.type === 'signInStep') {
      if (session && sender.tab?.id === session.tabId && message.step)
        stepDone(session, { step: message.step, host: message.host ?? '?' });
      respond(null);
      return undefined;
    } else return undefined;
    return true;
  },
);
