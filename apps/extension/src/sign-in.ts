// Signing in on formula1.com for a new token, when the user saved their F1 TV email and password
// in the settings: when the dashboard's token runs low and this browser has no newer one, the
// extension signs out on formula1.com, opens F1's sign-in page in a background tab, fills in the
// form and sends it. The new login-session cookie then goes to the dashboard as any other.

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
}

/** F1's sign-in page; after it, back to formula1.com. */
export const SIGN_IN_PAGE =
  'https://account.formula1.com/#/en/login?redirect=https%3A%2F%2Fwww.formula1.com%2Fen&lead_source=web_f1core';
/** After a sign-in that brought no token, the next one waits this long. */
export const RETRY_AFTER = 6 * 3600_000;
/** How long a sign-in may take before it counts as failed. */
export const SIGN_IN_TIMEOUT = 90_000;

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
 * Fills in F1's sign-in form and sends it. Runs in the sign-in page, so it uses nothing from
 * outside itself; it waits for the form, which the page draws after it loads.
 */
export async function fillSignInForm(email: string, password: string): Promise<'sent' | 'noForm'> {
  const find = () => {
    const pass = document.querySelector<HTMLInputElement>('input[type="password"]');
    const user = document.querySelector<HTMLInputElement>(
      'input[type="email"], input[name="Login" i], input[autocomplete="username"], input[name*="email" i]',
    );
    return pass && user ? { user, pass } : undefined;
  };
  let fields = find();
  for (let i = 0; !fields && i < 40; i++) {
    await new Promise((r) => setTimeout(r, 500));
    fields = find();
  }
  if (!fields) return 'noForm';
  // Set as typing would, so the page's own scripts see the values.
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  for (const [input, value] of [
    [fields.user, email],
    [fields.pass, password],
  ] as const) {
    input.focus();
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
  }
  await new Promise((r) => setTimeout(r, 300));
  const form = fields.pass.form;
  const button =
    form?.querySelector<HTMLButtonElement>('button[type="submit"], input[type="submit"]') ??
    document.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (button) button.click();
  else if (form) form.requestSubmit();
  else return 'noForm';
  return 'sent';
}
