// The extension API: `browser` in Firefox, `chrome` in Chrome; both return promises in MV3.
export const ext: typeof chrome = (globalThis as { browser?: typeof chrome }).browser ?? chrome;

/** The cookie formula1.com keeps the signed-in session (with the F1 TV token) in. */
export const F1_COOKIE = 'login-session';
/** What the extension may read cookies of. */
export const F1_ORIGINS = 'https://*.formula1.com/*';
export const F1_SITE = 'https://www.formula1.com/';
