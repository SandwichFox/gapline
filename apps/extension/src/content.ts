// Runs on formula1.com's pages and does nothing there, unless the page is the extension's own
// sign-in tab (sign-in.ts): then the background gives it the F1 TV email and password, and it does
// the sign-in a step at a time, saying what it did, until the page goes elsewhere or the
// background has what it needs.

import { ext } from './browser';
import { signInStep, type SignInStepResult } from './sign-in';

interface Credentials {
  email: string;
  password: string;
  passwordAllowed: boolean;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // A page that draws its next step without loading again gets more steps.
  for (let i = 0; i < 20; i++) {
    const credentials = (await ext.runtime.sendMessage({ type: 'signInPage' }).catch(() => null)) as
      Credentials | null | undefined;
    if (!credentials) return;
    const done: SignInStepResult = await signInStep(
      credentials.email,
      credentials.password,
      credentials.passwordAllowed,
    );
    await ext.runtime.sendMessage({ type: 'signInStep', ...done }).catch(() => undefined);
    await wait(done.step === 'sent' || done.step === 'link' ? 4000 : 1500);
  }
}

void main();
