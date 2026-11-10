import { newestToken, tokenStatus } from '@gapline/core';
import { Bookmark, Copy, Download, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { readAdmin, storeAdmin } from '../../lib/data/admin';
import { api, ApiError, useServerStatus } from '../../lib/data/api';
import { formatDate } from '../../lib/ui/format';
import { useToast } from '../../lib/ui/toast';
import { bookmarklet, useTokenHandoff } from '../../lib/data/token-handoff';
import { BrowserLogo, type Browser } from '../../components/ui/BrowserLogo';
import { Button, Row, Rows, StatusLine } from './controls';

/**
 * The F1 TV token: how long it lasts, the admin token that guards it, and the ways to renew it
 * (the browser extension, the bookmark, or pasting it).
 */
export function TokenSettings() {
  const { t } = useTranslation();
  const { data } = useServerStatus();
  const queryClient = useQueryClient();
  const [initialAdmin] = useState(readAdmin);
  const [admin, setAdmin] = useState(initialAdmin.value);
  const [remember, setRemember] = useState(initialAdmin.remember);
  const [token, setToken] = useState('');
  const [message, setMessage] = useState<string>();
  const status = data?.token;
  const until = (ms: number | undefined) =>
    ms ? formatDate(ms, { dateStyle: 'medium', timeStyle: 'short' }) : '–';

  const send = async (method: 'POST' | 'DELETE', input = token, done?: string) => {
    setMessage(undefined);
    storeAdmin(admin, remember);
    try {
      await api('/api/admin/f1tv-token', {
        method,
        headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/json' },
        body: method === 'POST' ? JSON.stringify({ token: input }) : undefined,
      });
      setToken('');
      setMessage(done ?? (method === 'POST' ? t('settings.tokenSaved') : t('settings.tokenRemoved')));
      void queryClient.invalidateQueries({ queryKey: ['status'] });
    } catch (err) {
      setMessage(
        err instanceof ApiError && err.status === 401
          ? t('settings.adminWrong')
          : String((err as Error).message),
      );
    }
  };

  const handoff = useTokenHandoff((values) => {
    const value = newestToken(values);
    const received = tokenStatus(value);
    if (!value || received.error) return setMessage(t('settings.handoffInvalid'));
    if (!received.valid) return setMessage(t('settings.handoffExpired'));
    if (status?.valid && received.expiresAt === status.expiresAt)
      return setMessage(t('settings.handoffSame', { until: until(received.expiresAt) }));
    if (status?.valid && (received.expiresAt ?? Infinity) < (status.expiresAt ?? Infinity))
      return setMessage(t('settings.handoffOlder', { until: until(status.expiresAt) }));
    setToken(value);
    if (admin) void send('POST', value, t('settings.handoffSaved', { until: until(received.expiresAt) }));
    else
      setMessage(
        t('settings.handoffReceived', {
          product: received.product ?? 'F1 TV',
          until: until(received.expiresAt),
        }),
      );
  });

  useEffect(() => {
    if (handoff) document.getElementById('f1tv-token')?.scrollIntoView({ block: 'start' });
  }, [handoff]);

  const shown = message ?? (handoff ? t('settings.handoffWaiting') : undefined);
  const how = (
    <details className="text-sm text-ink-2">
      <summary className="cursor-pointer">{t('settings.tokenHow')}</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        <li>{t('settings.tokenStep1')}</li>
        <li>{t('settings.tokenStep2')}</li>
        <li>{t('settings.tokenStep3')}</li>
        <li>{t('settings.tokenStep4')}</li>
      </ol>
    </details>
  );

  return (
    <Rows>
      <div className="flex flex-col gap-2 py-4">
        <StatusLine ok={status?.valid} warn={status?.present && !status.valid}>
          <span className="font-semibold text-ink-1">
            {!status?.present
              ? t('settings.tokenNone')
              : status.valid
                ? t('settings.tokenValid', {
                    product: status.product ?? 'F1 TV',
                    until: until(status.expiresAt),
                  })
                : t('settings.tokenExpired')}
          </span>
        </StatusLine>
        {shown ? (
          <p role="status" data-testid="token-message" className="text-sm font-medium">
            {shown}
          </p>
        ) : null}
      </div>
      {data?.adminEnabled ? (
        <>
          <Row label={t('settings.adminTokenLabel')} hint={t('settings.adminTokenHint')}>
            <div className="flex flex-col gap-2">
              <input
                type="password"
                value={admin}
                onChange={(e) => setAdmin(e.target.value)}
                placeholder={t('settings.adminToken')}
                aria-label={t('settings.adminToken')}
                autoComplete="off"
                className="w-72 max-w-full rounded-md border border-line bg-surface-2 px-3 py-1.5 text-sm"
              />
              <label className="flex items-center gap-2 text-sm text-ink-2">
                <input
                  type="checkbox"
                  role="switch"
                  className="switch"
                  checked={remember}
                  onChange={(e) => {
                    setRemember(e.target.checked);
                    if (admin) storeAdmin(admin, e.target.checked);
                  }}
                />
                {t('settings.rememberAdmin')}
              </label>
            </div>
          </Row>
          <Row label={t('settings.extensionTitle')} hint={t('settings.extensionAbout')} wide>
            <ExtensionSetup />
          </Row>
          <Row label={t('settings.bookmarkTitle')} wide>
            <Bookmarklet />
          </Row>
          <Row label={t('settings.tokenManual')} wide>
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void send('POST');
              }}
            >
              {how}
              <textarea
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={t('settings.tokenPlaceholder')}
                aria-label={t('settings.tokenPlaceholder')}
                rows={2}
                className="rounded-md border border-line bg-surface-2 px-3 py-2 font-mono text-xs"
              />
              <div className="flex gap-2">
                <Button type="submit" primary disabled={!admin || !token}>
                  {t('settings.tokenSave')}
                </Button>
                {status?.present ? (
                  <Button disabled={!admin} onClick={() => void send('DELETE')}>
                    {t('settings.tokenRemove')}
                  </Button>
                ) : null}
              </div>
            </form>
          </Row>
        </>
      ) : (
        <Row label={t('settings.tokenManual')} hint={t('settings.tokenEnv')} wide>
          {how}
        </Row>
      )}
    </Rows>
  );
}

/** The browser extension, which sends each new token from formula1.com by itself. */
function ExtensionSetup() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  // Mozilla's signed build where the build has it (see apps/extension/signed), else the zip; for
  // Chrome its page on the Chrome Web Store once it is there (see apps/extension/store).
  const { data: offer } = useQuery({
    queryKey: ['extension-downloads'],
    queryFn: async (): Promise<{ firefox: string; signed: boolean; chromeWebStore?: string } | null> => {
      const res = await fetch('/downloads/extension.json');
      return res.ok ? res.json() : null;
    },
    staleTime: Infinity,
  });
  const signed = offer?.signed === true;
  const store = offer?.chromeWebStore;
  return (
    <div className="flex flex-col gap-3 text-sm" data-testid="extension">
      <div className="flex flex-wrap gap-2">
        <ExtensionDownload
          browser="chrome"
          file="gapline-extension-chrome.zip"
          store={store}
          action={t(store ? 'settings.extensionAddTo' : 'settings.extensionDownloadFor')}
          label={t('settings.extensionForChrome')}
          install={Boolean(store)}
        />
        <ExtensionDownload
          browser="firefox"
          file={offer?.firefox ?? 'gapline-extension-firefox.zip'}
          action={t(signed ? 'settings.extensionAddTo' : 'settings.extensionDownloadFor')}
          label={t('settings.extensionForFirefox')}
          install={signed}
        />
      </div>
      <ul className="flex flex-col gap-1.5 text-ink-2">
        <li className="flex gap-2">
          <BrowserLogo browser="chrome" className="mt-0.5 size-4 shrink-0" />
          {store ? (
            <span>
              {t('settings.extensionChromeStore')}{' '}
              <a
                href="/downloads/gapline-extension-chrome.zip"
                download
                className="text-accent hover:underline"
              >
                {t('settings.extensionChromeZip')}
              </a>
            </span>
          ) : (
            <span>{t('settings.extensionChrome')}</span>
          )}
        </li>
        <li className="flex gap-2">
          <BrowserLogo browser="firefox" className="mt-0.5 size-4 shrink-0" />
          <span>{t(signed ? 'settings.extensionFirefoxSigned' : 'settings.extensionFirefox')}</span>
        </li>
      </ul>
      <p className="text-ink-2">
        {t('settings.extensionConnect')}{' '}
        <span className="inline-flex items-center gap-1.5">
          <code className="rounded bg-surface-2 px-1.5 py-0.5 text-ink-1">{location.origin}</code>
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard?.writeText(location.origin).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
            className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-xs"
          >
            <Copy size={12} />
            {copied ? t('settings.copied') : t('settings.copy')}
          </button>
        </span>
      </p>
    </div>
  );
}

/**
 * The extension for a browser family (see apps/extension/build.mjs), with its logo: a zip to save,
 * or (`install`) a signed .xpi, which Firefox installs when it follows the link, or its page on
 * the Chrome Web Store (`store`), which installs it there.
 */
function ExtensionDownload({
  browser,
  file,
  store,
  action,
  label,
  install = false,
}: {
  browser: Browser;
  file: string;
  store?: string;
  action: string;
  label: string;
  install?: boolean;
}) {
  return (
    <a
      href={store ?? `/downloads/${file}`}
      download={install ? undefined : true}
      {...(store ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      data-testid={`extension-${browser}`}
      className="flex items-center gap-3 rounded-panel border border-line bg-surface-2 py-2 pr-3.5 pl-3 text-ink-1 transition-colors hover:border-ink-3 hover:bg-surface-3"
    >
      <BrowserLogo browser={browser} className="size-7 shrink-0" />
      <span className="flex flex-col leading-tight">
        <span className="text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">{action}</span>
        <span className="font-bold">{label}</span>
      </span>
      {install ? (
        <Plus size={16} className="ml-1 text-ink-3" />
      ) : (
        <Download size={16} className="ml-1 text-ink-3" />
      )}
    </a>
  );
}

/** The "get token" bookmark, to drag into the bookmarks bar. */
function Bookmarklet() {
  const { t } = useTranslation();
  const showToast = useToast((s) => s.show);
  const link = useRef<HTMLAnchorElement>(null);
  const [copied, setCopied] = useState(false);
  const href = useMemo(
    () =>
      bookmarklet(location.origin, {
        site: t('bookmarklet.site'),
        cookie: t('bookmarklet.cookie'),
        popup: t('bookmarklet.popup'),
        timeout: t('bookmarklet.timeout', { origin: location.origin }),
      }),
    [t],
  );
  // React refuses javascript: URLs as props, so the address is set on the element directly.
  useEffect(() => {
    link.current?.setAttribute('href', href);
  }, [href]);

  return (
    <div className="flex flex-col gap-1.5 text-sm" data-testid="bookmarklet">
      <ol className="list-decimal space-y-1.5 pl-5 text-ink-2">
        <li>
          {t('settings.bookmarkStep1')}{' '}
          <a
            ref={link}
            draggable
            onClick={(e) => {
              e.preventDefault();
              showToast(t('settings.bookmarkDrag'));
            }}
            className="ml-1 inline-flex cursor-grab items-center gap-1 rounded-md border border-line bg-surface-2 px-2 py-0.5 font-medium text-ink-1"
          >
            <Bookmark size={13} />
            {t('settings.bookmarkName')}
          </a>
        </li>
        <li>{t('settings.bookmarkStep2')}</li>
        <li>{t('settings.bookmarkStep3')}</li>
      </ol>
      <details className="text-ink-2">
        <summary className="cursor-pointer">{t('settings.bookmarkManual')}</summary>
        <p className="mt-1">{t('settings.bookmarkManualHint')}</p>
        <div className="mt-1 flex gap-2">
          <input
            readOnly
            value={href}
            onFocus={(e) => e.target.select()}
            aria-label={t('settings.bookmarkName')}
            className="min-w-0 flex-1 rounded border border-line bg-surface-2 px-2 py-1 font-mono text-xs"
          />
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard?.writeText(href).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
            className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2.5 py-1 text-sm"
          >
            <Copy size={13} />
            {copied ? t('settings.copied') : t('settings.copy')}
          </button>
        </div>
      </details>
    </div>
  );
}
