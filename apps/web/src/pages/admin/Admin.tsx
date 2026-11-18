// The admin page (/admin, linked from the settings): the server's state, what DATA_DIR holds, every
// webhook and a little maintenance, behind the admin token (ADMIN_TOKEN on the server), asked for
// once and kept in this browser as in the settings. The server's settings come from its
// environment and are only shown here.

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, LogOut } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Hero, HeroBadge } from '../../components/ui/Hero';
import { PillLink } from '../../components/ui/PageSection';
import { forgetAdmin, readAdmin, storeAdmin } from '../../lib/data/admin';
import { checkAdmin } from '../../lib/data/admin-api';
import { ApiError, useServerStatus } from '../../lib/data/api';
import { Button, Row, Rows } from '../settings/controls';
import { GameCard } from './GameCard';
import { AdminCard, MaintenanceCard, StatusCard, StatusTiles, StorageCard, WebhooksCard } from './cards';

export function Admin() {
  const { t } = useTranslation();
  const { data: status } = useServerStatus();
  const [token, setToken] = useState(() => readAdmin().value);
  const check = useQuery({
    queryKey: ['admin-check', token],
    queryFn: () => checkAdmin(token),
    enabled: Boolean(token && status?.adminEnabled),
    retry: false,
    staleTime: Infinity,
  });
  const queryClient = useQueryClient();
  const wrong = check.error instanceof ApiError && check.error.status === 401;

  let content: ReactNode = null;
  if (status && !status.adminEnabled)
    content = (
      <AdminCard title={t('admin.title')} testId="admin-disabled">
        <Rows>
          <Row label={t('admin.disabled')} hint={t('admin.disabledHint')} />
        </Rows>
      </AdminCard>
    );
  else if (status && (!token || wrong))
    content = (
      <AdminLogin
        wrong={wrong}
        onDone={(value) => {
          void queryClient.invalidateQueries({ queryKey: ['webhooks'] });
          setToken(value);
        }}
      />
    );
  else if (check.isSuccess)
    content = (
      <>
        <StatusCard />
        <GameCard />
        <StorageCard />
        <WebhooksCard />
        <MaintenanceCard />
      </>
    );
  else if (check.error) content = <p className="text-sm text-s-critical">{String(check.error.message)}</p>;

  return (
    <div className="page flex flex-col gap-6" style={{ maxWidth: '64rem' }} data-testid="admin">
      <Hero
        page
        eyebrow={
          <>
            <HeroBadge>{t('admin.badge')}</HeroBadge>
            {status?.build.version ? <span>v{status.build.version}</span> : null}
          </>
        }
        title={t('admin.title')}
        subtitle={t('admin.subtitle')}
        actions={
          <>
            <PillLink to="/settings" light>
              <ArrowLeft size={14} /> {t('admin.backToSettings')}
            </PillLink>
            {check.isSuccess ? (
              <button
                type="button"
                onClick={() => {
                  forgetAdmin();
                  setToken('');
                  void queryClient.invalidateQueries({ queryKey: ['webhooks'] });
                }}
                className="inline-flex items-center gap-1.5 rounded-full border-2 border-white px-4 py-1.5 text-sm font-bold text-white hover:bg-white hover:text-black"
              >
                <LogOut size={14} /> {t('admin.signOut')}
              </button>
            ) : null}
          </>
        }
      >
        {check.isSuccess && status ? <StatusTiles /> : null}
      </Hero>
      {content}
    </div>
  );
}

/** Asks for the admin token once and checks it with the server before keeping it. */
function AdminLogin({ wrong, onDone }: { wrong: boolean; onDone: (token: string) => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [remember, setRemember] = useState(() => readAdmin().remember);
  const [message, setMessage] = useState<string | undefined>(wrong ? t('settings.adminWrong') : undefined);
  const [busy, setBusy] = useState(false);
  return (
    <AdminCard title={t('admin.signIn')} testId="admin-login">
      <form
        className="flex flex-col gap-3 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setMessage(undefined);
          checkAdmin(value).then(
            () => {
              storeAdmin(value, remember);
              onDone(value);
            },
            (err: Error) => {
              setBusy(false);
              setMessage(
                err instanceof ApiError && err.status === 401 ? t('settings.adminWrong') : err.message,
              );
            },
          );
        }}
      >
        <p className="text-sm text-ink-2">{t('admin.signInHint')}</p>
        <input
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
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
            onChange={(e) => setRemember(e.target.checked)}
          />
          {t('settings.rememberAdmin')}
        </label>
        {message ? (
          <p role="status" className="text-sm font-medium text-s-critical">
            {message}
          </p>
        ) : null}
        <div>
          <Button type="submit" primary disabled={!value || busy}>
            {t('admin.signInButton')}
          </Button>
        </div>
      </form>
    </AdminCard>
  );
}
