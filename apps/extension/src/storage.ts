import { ext } from './browser';
import type { SignInSettings, SignInState } from './sign-in';
import type { Settings, State } from './sync';

export async function loadSettings(): Promise<Settings> {
  const { settings } = await ext.storage.local.get('settings');
  return (settings as Settings | undefined) ?? {};
}

export function saveSettings(settings: Settings): Promise<void> {
  return ext.storage.local.set({ settings });
}

export async function loadState(): Promise<State | undefined> {
  const { state } = await ext.storage.local.get('state');
  return state as State | undefined;
}

export function saveState(state: State): Promise<void> {
  return ext.storage.local.set({ state });
}

/** Asks the background to check now; resolves with the new state. */
export function checkNow(): Promise<State> {
  return ext.runtime.sendMessage({ type: 'check' });
}

/** The F1 TV email and password for signing in by itself, when the user saved them. */
export async function loadSignIn(): Promise<SignInSettings | undefined> {
  const { signIn } = await ext.storage.local.get('signIn');
  return signIn as SignInSettings | undefined;
}

export function saveSignIn(signIn: SignInSettings | undefined): Promise<void> {
  return signIn ? ext.storage.local.set({ signIn }) : ext.storage.local.remove('signIn');
}

export async function loadSignInState(): Promise<SignInState | undefined> {
  const { signInState } = await ext.storage.local.get('signInState');
  return signInState as SignInState | undefined;
}

export function saveSignInState(signInState: SignInState): Promise<void> {
  return ext.storage.local.set({ signInState });
}

/** Asks the background to sign in on formula1.com now; resolves with how it went. */
export function signInNow(): Promise<SignInState | undefined> {
  return ext.runtime.sendMessage({ type: 'signIn' });
}
