// The toolbar popup and the settings page: the dashboard's token and this browser's, what to do
// next, and (settings) the dashboard's address and admin token, and the F1 TV sign-in.

import { ext, F1_ORIGINS, F1_SITE } from './browser';
import type { SignInSettings, SignInState } from './sign-in';
import {
  checkNow,
  loadSettings,
  loadSignIn,
  loadSignInState,
  loadState,
  saveSettings,
  saveSignIn,
  signInNow,
} from './storage';
import { check, dashboardOrigin, renewalDue, type Settings, type State } from './sync';

const page = document.body.dataset.page === 'options' ? 'options' : 'popup';
const app = document.getElementById('app')!;
const msg = (key: string, ...subs: string[]) => ext.i18n.getMessage(key, subs) || key;
const lang = ext.i18n.getUILanguage();
const when = (t: number) =>
  new Intl.DateTimeFormat(lang, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(t);
const time = (t: number) => new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(t);

type Child = Node | string | null | undefined | false;
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { dataset?: Record<string, string> } = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const { dataset, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  if (dataset) Object.assign(node.dataset, dataset);
  for (const c of children) if (c) node.append(c);
  return node;
}

/** Gapline's mark, as the dashboard's (apps/web/src/components/Mark.tsx). */
function mark(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 76.12 70');
  svg.setAttribute('class', 'mark');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M42 25H22L16 31V79L22 85H42V71H30V39H42ZM58 15H78L84 21V69L78 75H58V61H70V29H58Z');
  path.setAttribute('transform', 'matrix(1 0 -0.14 1 -4.94 -15)');
  path.setAttribute('fill-rule', 'evenodd');
  svg.append(path);
  return svg;
}

let settings: Settings = {};
let state: State | undefined;
let signIn: SignInSettings | undefined;
let signInState: SignInState | undefined;
let checking = false;
const live = el('div', { className: 'live' });
const noteBox = el('p', { role: 'status', hidden: true });

function row(label: string, tone: 'good' | 'warn' | 'bad', text: string, testId: string) {
  return el(
    'div',
    { className: 'row', dataset: { testid: testId } },
    el('span', { className: `dot ${tone}` }),
    el('span', { className: 'label' }, label),
    el('span', { className: 'value' }, text),
  );
}

function status(): HTMLElement {
  if (!state) return el('p', { className: 'muted' }, msg('checking'));
  const now = Date.now();
  const due = renewalDue(state, now);
  const d = state.dashboard;
  const b = state.browser;
  const rows = el('div', { className: 'rows' });
  if (state.problem !== 'setup' && state.problem !== 'unreachable')
    rows.append(
      row(
        msg('dashboard'),
        !d?.valid || state.problem ? 'bad' : due ? 'warn' : 'good',
        !d?.present
          ? msg('token_none')
          : !d.valid
            ? msg('token_expired')
            : d.expiresAt
              ? msg('token_valid', when(d.expiresAt))
              : msg('token_valid_open'),
        'dashboard-token',
      ),
    );
  rows.append(
    row(
      'formula1.com',
      b.valid ? 'good' : 'bad',
      !b.present
        ? msg('signed_out')
        : !b.valid
          ? msg('signed_in_expired')
          : msg('signed_in', b.expiresAt ? when(b.expiresAt) : '–'),
      'browser-token',
    ),
  );

  // On the settings page the form is right below.
  const problem =
    state.problem === 'setup' && page === 'options' ? 'problem_setup_below' : `problem_${state.problem}`;
  const advice = state.problem
    ? el('p', { className: 'box bad', role: 'alert' }, msg(problem))
    : due
      ? el('p', { className: 'box warn', role: 'status' }, msg('renew'))
      : null;
  const signedIn =
    signIn && signInState
      ? signInState.result
        ? msg(`signin_${signInState.result}`, when(signInState.at)) +
          (signInState.result !== 'ok' && signInState.step ? ` [${signInState.step}]` : '')
        : msg('signin_running') + (signInState.step ? ` [${signInState.step}]` : '')
      : '';
  const meta = [
    msg('checked_at', time(state.checkedAt)),
    state.sentAt ? msg('sent_at', when(state.sentAt)) : '',
    signedIn,
  ]
    .filter(Boolean)
    .join(' · ');
  return el(
    'section',
    { className: 'status', dataset: { testid: 'status' } },
    rows,
    advice,
    el('p', { className: 'muted small' }, checking ? msg('checking') : meta),
  );
}

function actions(): HTMLElement {
  const due = state ? renewalDue(state, Date.now()) : false;
  const origin = dashboardOrigin(settings.dashboard);
  const setupMissing = state?.problem === 'setup';
  return el(
    'div',
    { className: 'actions' },
    el('button', {
      className: !setupMissing && (due || state?.browser.present === false) ? 'primary' : '',
      textContent: msg('open_f1'),
      onclick: () => void ext.tabs.create({ url: F1_SITE }),
    }),
    el('button', {
      textContent: msg('check_now'),
      disabled: checking,
      onclick: () => void refresh(),
    }),
    page === 'popup'
      ? el('button', {
          className: setupMissing ? 'primary' : '',
          textContent: msg('settings'),
          onclick: () => void ext.runtime.openOptionsPage(),
        })
      : null,
    origin
      ? el('a', {
          href: `${origin}/settings#f1tv-token`,
          target: '_blank',
          textContent: msg('open_dashboard'),
        })
      : null,
  );
}

/** The settings form, built once so typing survives the status redrawing around it. */
function setup(): HTMLElement {
  const address = el('input', {
    id: 'address',
    value: settings.dashboard ?? '',
    placeholder: 'http://localhost:3000',
    spellcheck: false,
  });
  const admin = el('input', {
    id: 'admin',
    type: 'password',
    autocomplete: 'off',
    placeholder: settings.admin ? '••••••••' : '',
  });
  const form = el(
    'form',
    { className: 'setup', dataset: { testid: 'setup' } },
    el('h2', {}, msg('setup_heading')),
    el('label', { htmlFor: 'address' }, msg('setup_address')),
    address,
    el('label', { htmlFor: 'admin' }, msg('setup_admin')),
    admin,
    el(
      'div',
      { className: 'actions' },
      el('button', { type: 'submit', className: 'primary' }, msg('setup_connect')),
    ),
    noteBox,
    el('p', { className: 'muted small' }, msg('privacy')),
  );
  form.onsubmit = (e) => {
    e.preventDefault();
    void connect(address.value, admin.value || settings.admin || '');
  };
  return form;
}

/** The F1 TV email and password for signing in by itself, kept only in this browser. */
function signInForm(): HTMLElement {
  const email = el('input', {
    id: 'f1-email',
    type: 'email',
    autocomplete: 'off',
    value: signIn?.email ?? '',
    spellcheck: false,
  });
  const password = el('input', {
    id: 'f1-password',
    type: 'password',
    autocomplete: 'new-password',
    placeholder: signIn ? '••••••••' : '',
  });
  const note = el('p', { role: 'status', hidden: true });
  const tell = (text: string, tone?: 'good' | 'bad') => {
    note.className = `box ${tone ?? ''}`;
    note.textContent = text;
    note.hidden = false;
  };
  const forget = el('button', {
    type: 'button',
    textContent: msg('signin_forget'),
    hidden: !signIn,
    onclick: () =>
      void (async () => {
        signIn = undefined;
        await saveSignIn(undefined);
        email.value = '';
        password.placeholder = '';
        forget.hidden = now.hidden = true;
        tell(msg('signin_forgotten'));
        render();
      })(),
  });
  const now = el('button', {
    type: 'button',
    textContent: msg('signin_now'),
    hidden: !signIn,
    onclick: () =>
      void (async () => {
        now.disabled = true;
        tell(msg('signin_running'));
        const result = await signInNow().finally(() => (now.disabled = false));
        tell(
          (result?.result
            ? msg(`signin_${result.result}`, when(result.at))
            : msg('signin_failed', when(Date.now()))) +
            (result?.result !== 'ok' && result?.step ? ` [${result.step}]` : ''),
          result?.result === 'ok' ? 'good' : 'bad',
        );
      })(),
  });
  const form = el(
    'form',
    { className: 'setup', dataset: { testid: 'sign-in' } },
    el('h2', {}, msg('signin_heading')),
    el('p', { className: 'muted small' }, msg('signin_explain')),
    el('label', { htmlFor: 'f1-email' }, msg('signin_email')),
    email,
    el('label', { htmlFor: 'f1-password' }, msg('signin_password')),
    password,
    el(
      'div',
      { className: 'actions' },
      el('button', { type: 'submit', className: 'primary' }, msg('signin_save')),
      now,
      forget,
    ),
    note,
  );
  form.onsubmit = (e) => {
    e.preventDefault();
    const pass = password.value || signIn?.password || '';
    if (!email.value.trim() || !pass) return tell(msg('signin_missing'), 'bad');
    void (async () => {
      signIn = { email: email.value.trim(), password: pass };
      await saveSignIn(signIn);
      password.value = '';
      password.placeholder = '••••••••';
      forget.hidden = now.hidden = false;
      tell(msg('signin_saved'), 'good');
      render();
    })();
  };
  return form;
}

async function connect(input: string, admin: string) {
  const origin = dashboardOrigin(input);
  if (!origin) return say(msg('setup_badAddress'), 'bad');
  // Asked first, while the click still counts as the user's. Patterns match any port.
  const url = new URL(origin);
  const granted = await ext.permissions
    .request({ origins: [`${url.protocol}//${url.hostname}/*`, F1_ORIGINS] })
    .catch(() => false);
  if (!granted) return say(msg('setup_noPermission'), 'bad');
  const result = await check(origin, admin, (i, init) => fetch(i, init));
  if (result !== 'ok') return say(msg(`problem_${result}`), 'bad');
  settings = { dashboard: origin, admin };
  await saveSettings(settings);
  say(msg('setup_connected', origin), 'good');
  await refresh();
}

function say(text: string, tone?: 'good' | 'bad') {
  noteBox.className = `box ${tone ?? ''}`;
  noteBox.textContent = text;
  noteBox.hidden = false;
}

/** Redraws the status and the buttons; the settings form stays as it is. */
function render() {
  live.replaceChildren(status(), actions());
}

async function refresh() {
  checking = true;
  render();
  try {
    state = await checkNow();
  } finally {
    checking = false;
    render();
  }
}

// The background's checks show up while the page is open.
ext.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.signInState?.newValue) signInState = changes.signInState.newValue as SignInState;
  if (changes.state?.newValue) state = changes.state.newValue as State;
  if (changes.state?.newValue || changes.signInState?.newValue) render();
});

async function main() {
  document.documentElement.lang = lang;
  document.title = msg('name');
  [settings, state, signIn, signInState] = await Promise.all([
    loadSettings(),
    loadState(),
    loadSignIn(),
    loadSignInState(),
  ]);
  app.replaceChildren(el('header', {}, mark(), el('h1', {}, msg('heading'))), live);
  if (page === 'options') app.append(setup(), signInForm());
  render();
  await refresh();
}

void main();
