// Renewing the F1 TV token from a bookmark: on formula1.com the bookmarklet reads the
// `login-session` cookies, opens this dashboard's settings and passes them with postMessage, so the
// token never appears in a URL or the browser history. There can be an old and a new cookie side
// by side; the settings take the newest token.

import { useEffect, useEffectEvent, useState } from 'react';
import { useSearchParams } from 'react-router';

/** The only page the bookmarklet runs on and the only origin a token is accepted from. */
export const F1_ORIGIN = 'https://www.formula1.com';
const PARAM = 'token-from';
const READY = 'f1dash:ready';
const TOKEN = 'f1dash:token';

export interface BookmarkletMessages {
  /** Run somewhere other than www.formula1.com. */
  site: string;
  /** No readable login-session cookie. */
  cookie: string;
  /** The new tab was blocked. */
  popup: string;
  /** The dashboard never answered. */
  timeout: string;
}

/** The bookmark's URL for a dashboard at `origin`. */
export function bookmarklet(origin: string, m: BookmarkletMessages): string {
  const code =
    `(()=>{const D=${JSON.stringify(origin)},M=${JSON.stringify(m)};` +
    `if(location.origin!==${JSON.stringify(F1_ORIGIN)}){alert(M.site);return}` +
    `const c=document.cookie.split(/;\\s*/).filter(x=>x.startsWith('login-session=')).map(x=>x.slice(14));` +
    `if(!c.length){alert(M.cookie);return}` +
    `const w=open(D+'/settings?${PARAM}=f1','_blank');` +
    `if(!w){alert(M.popup);return}` +
    `let ok=false;` +
    `const on=e=>{if(e.origin!==D||e.source!==w||!e.data||e.data.type!=='${READY}')return;` +
    `ok=true;removeEventListener('message',on);` +
    `w.postMessage({type:'${TOKEN}',values:c},D)};` +
    `addEventListener('message',on);` +
    `setTimeout(()=>{if(!ok){removeEventListener('message',on);alert(M.timeout)}},20000)})()`;
  return `javascript:${encodeURIComponent(code)}`;
}

/**
 * On a settings page opened by the bookmarklet: tells formula1.com it is ready and calls
 * `onToken` with the cookie values it sends back. Returns whether the page was opened that way.
 */
export function useTokenHandoff(onToken: (values: string[]) => void): boolean {
  const [params, setParams] = useSearchParams();
  const [handoff] = useState(() => params.get(PARAM) === 'f1' && Boolean(window.opener));
  const deliver = useEffectEvent(onToken);

  useEffect(() => {
    if (!handoff) return;
    // A reload should not wait for formula1.com again.
    setParams(
      (p) => {
        p.delete(PARAM);
        return p;
      },
      { replace: true },
    );
    const opener = window.opener as Window | null;
    let done = false;
    const onMessage = (e: MessageEvent) => {
      if (done || e.origin !== F1_ORIGIN || e.source !== opener) return;
      const data = e.data as { type?: unknown; value?: unknown; values?: unknown } | null;
      if (data?.type !== TOKEN) return;
      // Bookmarks made before several cookies were read send one `value`.
      const values = Array.isArray(data.values) ? (data.values as unknown[]) : [data.value];
      if (
        values.length === 0 ||
        values.length > 10 ||
        !values.every((v): v is string => typeof v === 'string' && v.length <= 20_000)
      )
        return;
      done = true;
      clearInterval(timer);
      deliver(values);
    };
    window.addEventListener('message', onMessage);
    const ping = () => opener?.postMessage({ type: READY }, F1_ORIGIN);
    ping();
    let pings = 0;
    const timer = setInterval(() => (++pings > 15 ? clearInterval(timer) : ping()), 1000);
    return () => {
      window.removeEventListener('message', onMessage);
      clearInterval(timer);
    };
  }, [handoff, setParams]);

  return handoff;
}
