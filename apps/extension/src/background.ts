// Watches formula1.com's login cookie and checks the dashboard every hour; sends a newer token as
// soon as there is one, and marks the toolbar icon when it's time to sign in again.

import { ext, F1_COOKIE } from './browser';
import { loadSettings, loadState, saveState } from './storage';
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
  return running;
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
  if (message?.type !== 'check') return undefined;
  void check().then(respond);
  return true;
});
