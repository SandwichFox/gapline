// Before the stored state is read: what F1 Dash stored moves to Gapline's keys.
import '../../lib/ui/storage-migration';
import { CircleAlert, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useServerStatus } from '../../lib/data/api';
import { formatDate } from '../../lib/ui/format';

/** Warn this long before the F1 TV token runs out. */
const WARN_MS = 48 * 3600_000;
const DISMISS_KEY = 'gapline.tokenBannerDismissed';

/** A notice when the server's F1 TV token is about to expire or already has. */
export function TokenBanner() {
  const { t } = useTranslation();
  const { data } = useServerStatus();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY);
    } catch {
      return null;
    }
  });
  const token = data?.token;
  if (!token?.present) return null;
  const expired = !token.valid;
  if (!expired && (token.expiresAt === undefined || token.expiresAt - Date.now() > WARN_MS)) return null;
  // Dismissing hides the notice for this token and state only.
  const key = `${token.expiresAt ?? ''}:${expired}`;
  if (dismissed === key) return null;

  return (
    <div
      role="status"
      data-testid="token-banner"
      className="flex items-center gap-2 border-b border-line bg-surface-2 px-3 py-1.5 text-sm"
    >
      <CircleAlert size={15} className={`shrink-0 ${expired ? 'text-s-critical' : 'text-s-warning'}`} />
      <span className="min-w-0 flex-1">
        {expired
          ? t('tokenBanner.expired')
          : t('tokenBanner.expiring', {
              until: formatDate(token.expiresAt, { dateStyle: 'medium', timeStyle: 'short' }),
            })}{' '}
        <Link to="/settings#f1tv-token" className="font-medium underline underline-offset-2">
          {t('tokenBanner.action')}
        </Link>
      </span>
      <button
        type="button"
        aria-label={t('tokenBanner.dismiss')}
        onClick={() => {
          try {
            sessionStorage.setItem(DISMISS_KEY, key);
          } catch {
            // storage unavailable: hide for this page view only
          }
          setDismissed(key);
        }}
        className="rounded p-0.5 text-ink-3 hover:text-ink-1"
      >
        <X size={14} />
      </button>
    </div>
  );
}
