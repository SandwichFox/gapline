// Signing in on formula1.com for a new token, when the user saved their F1 TV email and password
// in the settings: when the dashboard's token runs low and this browser has no newer one, the
// extension signs out on formula1.com, opens it in a background tab and goes the way a person
// would: Sign In, then F1's sign-in pages (id.formula1.com), the email and the password, on one
// page or one after the other. The new login-session cookie then goes to the dashboard as any other.
// F1's sign-in address changes with every visit (OAuth), so it starts from the Sign In link.

import { renewalDue, type State } from './sync';

export interface SignInSettings {
  email: string;
  password: string;
}

/** How a sign-in went: a new token, F1's page without its form, or no new token in time. */
export type SignInResult = 'ok' | 'noForm' | 'failed';

export interface SignInState {
  at: number;
  result?: SignInResult;
  /** The last step and the site it was on, as in "link · www.formula1.com", to tell where it stopped. */
  step?: string;
}

/** Where a sign-in starts: formula1.com, with its Sign In link. */
export const START_PAGE = 'https://www.formula1.com/en';
/** After a sign-in that brought no token, the next one waits this long. */
export const RETRY_AFTER = 6 * 3600_000;
/** How long a sign-in may take before it counts as failed. */
export const SIGN_IN_TIMEOUT = 120_000;

/** Whether to sign in now: the dashboard needs a new token and the last try was long enough ago. */
export function signInDue(
  signIn: SignInSettings | undefined,
  state: State,
  last: SignInState | undefined,
  now: number,
): boolean {
  if (!signIn?.email || !signIn.password || !renewalDue(state, now)) return false;
  return !last || now - last.at >= RETRY_AFTER;
}

/**
 * What a sign-in step did on the page in front of it: followed the Sign In link, sent the email
 * (when F1 asks for the password next), sent the password, or found nothing to do.
 */
export type SignInStep = 'link' | 'email' | 'sent' | 'nothing';

export interface SignInStepResult {
  step: SignInStep;
  /** The site the step ran on. */
  host: string;
}

/**
 * Does the next step of signing in on the page in front of it. Runs in that page, so it uses
 * nothing from outside itself; it waits a little for pages that draw their form after loading.
 */
export async function signInStep(
  email: string,
  password: string,
  /** False once the password went in: a second try could lock the account. */
  passwordAllowed = true,
): Promise<SignInStepResult> {
  const done = (step: SignInStep): SignInStepResult => ({ step, host: location.hostname });
  const visible = (el: Element | null): el is HTMLElement =>
    el instanceof HTMLElement && el.getClientRects().length > 0 && !(el as HTMLInputElement).disabled;
  const first = <T extends Element>(selector: string) =>
    [...document.querySelectorAll<T>(selector)].find(visible) as (T & HTMLElement) | undefined;
  const words = /^(sign in|log ?in|continue|next|submit|weiter|anmelden|einloggen)$/i;
  const find = () => {
    const pass = first<HTMLInputElement>('input[type="password"]');
    const user = first<HTMLInputElement>(
      'input[type="email"], input[name="Login" i], input[name*="user" i], input[name*="email" i], input[autocomplete="username"], input[autocomplete="email"], input[id*="email" i], input[id*="user" i]',
    );
    // formula1.com's own Sign In link (not on F1's sign-in pages themselves).
    const link = /(^|\.)id\.formula1\.com$/.test(location.hostname)
      ? undefined
      : [...document.querySelectorAll<HTMLElement>('a, button')].find(
          (el) =>
            visible(el) &&
            (/^\s*(sign in|log ?in|anmelden)\s*$/i.test(el.textContent ?? '') ||
              /\/(login|sign-?in)\b/i.test((el as HTMLAnchorElement).href ?? '')),
        );
    return { pass, user, link };
  };
  let found = find();
  for (let i = 0; i < 30 && !found.pass && !found.user && !found.link; i++) {
    await new Promise((r) => setTimeout(r, 500));
    found = find();
  }
  // Set as typing would, so the page's own scripts see the values.
  const type = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    input.focus();
    setter.call(input, value);
    for (const event of ['input', 'change', 'blur']) input.dispatchEvent(new Event(event, { bubbles: true }));
  };
  const submit = async (input: HTMLInputElement) => {
    await new Promise((r) => setTimeout(r, 300));
    const scope = input.form ?? document;
    const button =
      [...scope.querySelectorAll<HTMLElement>('button[type="submit"], input[type="submit"]')].find(visible) ??
      [...scope.querySelectorAll<HTMLElement>('button, [role="button"]')].find(
        (el) => visible(el) && words.test((el.textContent ?? (el as HTMLInputElement).value ?? '').trim()),
      );
    if (button) button.click();
    else if (input.form) input.form.requestSubmit();
    else input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  };
  const { pass, user, link } = found;
  if (pass) {
    if (!passwordAllowed) return done('nothing');
    if (user && user.value.trim() !== email) type(user, email);
    type(pass, password);
    await submit(pass);
    return done('sent');
  }
  if (user) {
    type(user, email);
    await submit(user);
    return done('email');
  }
  if (link) {
    // Going to the link's address works where a script's click doesn't count as one.
    const href = link instanceof HTMLAnchorElement ? link.href : '';
    if (/^https:\/\/[\w.-]*formula1\.com\//.test(href)) location.assign(href);
    else link.click();
    return done('link');
  }
  return done('nothing');
}
