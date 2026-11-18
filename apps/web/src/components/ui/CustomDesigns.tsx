// Settings → Appearance: the custom designs on this server and in this browser, uploading one, and
// choosing one, which asks once whether the user takes it on as theirs: Gapline neither makes nor
// checks them. One in use is marked as unofficial, with the way to turn it off.

import { MAX_DESIGN_BYTES, type CustomDesignError, type CustomDesignMeta } from '@gapline/core';
import { Trash2, Upload, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  customDesignKey,
  MAX_LOCAL_DESIGNS,
  useLocalDesigns,
  useServerDesigns,
} from '../../lib/ui/customDesigns';
import { useSettings } from '../../lib/ui/settings';

type Pending = { key: string; meta: CustomDesignMeta; label: string };
type UploadError = CustomDesignError | 'full' | 'read' | 'notCss';

/** The unofficial mark: on every custom design, and on the one in use. */
function Unofficial() {
  const { t } = useTranslation();
  return (
    <span className="shrink-0 rounded bg-s-warning/20 px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wide text-s-warning uppercase">
      {t('appearance.customDesigns.unofficial')}
    </span>
  );
}

export function CustomDesigns() {
  const { t } = useTranslation();
  const customDesign = useSettings((s) => s.customDesign);
  const consent = useSettings((s) => s.customDesignConsent);
  const set = useSettings((s) => s.set);
  const server = useServerDesigns().data?.designs ?? [];
  const local = useLocalDesigns((s) => s.designs);
  const addLocal = useLocalDesigns((s) => s.add);
  const removeLocal = useLocalDesigns((s) => s.remove);
  const [pending, setPending] = useState<Pending>();
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const file = useRef<HTMLInputElement>(null);

  const apply = (p: Pending) => set({ customDesign: p.key, design: p.meta.base, customDesignConsent: true });
  const choose = (p: Pending) => (consent ? apply(p) : setPending(p));
  const label = (meta: CustomDesignMeta, id: string) => meta.name ?? id;
  const errorText = (e: UploadError) =>
    t(`appearance.customDesigns.errors.${e}`, { kb: MAX_DESIGN_BYTES / 1024, n: MAX_LOCAL_DESIGNS });

  const active =
    customDesign &&
    (customDesign.startsWith('server:')
      ? server.find((d) => customDesignKey('server', d.id) === customDesign)
      : local.find((d) => customDesignKey('local', d.id) === customDesign));
  const activeName = active ? label(active, active.id) : customDesign?.split(':')[1];

  const upload = async (f: File) => {
    if (!/\.css$/i.test(f.name) && f.type !== 'text/css') {
      setMessage({ ok: false, text: errorText('notCss') });
      return;
    }
    let css: string;
    try {
      css = await f.text();
    } catch {
      setMessage({ ok: false, text: errorText('read') });
      return;
    }
    const added = addLocal(f.name, css);
    setMessage(
      added.ok
        ? {
            ok: true,
            text: t('appearance.customDesigns.added', { name: label(added.design, added.design.id) }),
          }
        : { ok: false, text: errorText(added.error) },
    );
  };

  const row = (
    key: string,
    meta: CustomDesignMeta & { id: string; error?: CustomDesignError },
    remove?: () => void,
  ): ReactNode => {
    const inUse = customDesign === key;
    const details = [
      meta.author ? t('appearance.customDesigns.by', { author: meta.author }) : undefined,
      t('appearance.customDesigns.over', { design: t(`appearance.designs.${meta.base}`) }),
      meta.description,
    ].filter(Boolean);
    return (
      <li
        key={key}
        data-testid="custom-design"
        data-key={key}
        className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${inUse ? 'border-ink-1 bg-surface-3' : 'border-line bg-surface-2'}`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold">{label(meta, meta.id)}</span>
            <Unofficial />
          </div>
          <p className="truncate text-xs text-ink-3">{details.join(' · ')}</p>
          {meta.error ? (
            <p className="text-xs text-s-critical">
              {t('appearance.customDesigns.refused', { reason: errorText(meta.error) })}
            </p>
          ) : null}
        </div>
        {inUse ? (
          <span className="text-xs font-semibold text-ink-2">{t('appearance.customDesigns.inUse')}</span>
        ) : (
          <button
            type="button"
            disabled={Boolean(meta.error)}
            onClick={() => choose({ key, meta, label: label(meta, meta.id) })}
            className="rounded-full border-2 border-ink-1 px-3 py-0.5 text-xs font-bold text-ink-1 enabled:hover:bg-ink-1 enabled:hover:text-page disabled:opacity-40"
          >
            {t('appearance.customDesigns.use')}
          </button>
        )}
        {remove ? (
          <button
            type="button"
            onClick={remove}
            aria-label={t('appearance.customDesigns.remove', { name: label(meta, meta.id) })}
            title={t('appearance.customDesigns.remove', { name: label(meta, meta.id) })}
            className="rounded p-1 text-ink-3 hover:bg-surface-3 hover:text-ink-1"
          >
            <Trash2 size={14} />
          </button>
        ) : null}
      </li>
    );
  };

  return (
    <div className="flex max-w-2xl flex-col gap-3" data-testid="custom-designs">
      {customDesign ? (
        <div
          role="status"
          data-testid="custom-design-active"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-s-warning/40 bg-s-warning/10 px-3 py-2 text-sm"
        >
          <Unofficial />
          <span className="min-w-0 flex-1">{t('appearance.customDesigns.active', { name: activeName })}</span>
          <button
            type="button"
            onClick={() => set({ customDesign: undefined })}
            className="rounded-full border-2 border-ink-1 px-3 py-0.5 text-xs font-bold text-ink-1 hover:bg-ink-1 hover:text-page"
          >
            {t('appearance.customDesigns.turnOff')}
          </button>
        </div>
      ) : null}

      {server.length ? (
        <section className="flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold tracking-wide text-ink-3 uppercase">
            {t('appearance.customDesigns.server')}
          </h3>
          <ul className="flex flex-col gap-1.5">
            {server.map((d) => row(customDesignKey('server', d.id), d))}
          </ul>
        </section>
      ) : null}
      {local.length ? (
        <section className="flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold tracking-wide text-ink-3 uppercase">
            {t('appearance.customDesigns.local')}
          </h3>
          <ul className="flex flex-col gap-1.5">
            {local.map((d) => row(customDesignKey('local', d.id), d, () => removeLocal(d.id)))}
          </ul>
        </section>
      ) : null}
      {!server.length && !local.length ? (
        <p className="text-sm text-ink-3">{t('appearance.customDesigns.none')}</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => file.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink-1 px-3.5 py-1 text-sm font-bold text-ink-1 hover:bg-ink-1 hover:text-page"
        >
          <Upload size={14} /> {t('appearance.customDesigns.upload')}
        </button>
        <input
          ref={file}
          type="file"
          accept=".css,text/css"
          className="hidden"
          data-testid="custom-design-file"
          aria-label={t('appearance.customDesigns.upload')}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void upload(f);
          }}
        />
        {message ? (
          <span
            role={message.ok ? 'status' : 'alert'}
            data-testid="custom-design-message"
            className={`text-sm ${message.ok ? 'text-ink-2' : 'text-s-critical'}`}
          >
            {message.text}
          </span>
        ) : null}
      </div>
      <p className="text-xs text-ink-3">{t('appearance.customDesigns.safeMode')}</p>

      {pending ? (
        <ConsentDialog
          name={pending.label}
          onCancel={() => setPending(undefined)}
          onAccept={() => {
            apply(pending);
            setPending(undefined);
          }}
        />
      ) : null}
    </div>
  );
}

/** Asked the first time a custom design is chosen: it is the user's own risk. */
function ConsentDialog({
  name,
  onAccept,
  onCancel,
}: {
  name: string;
  onAccept: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const title = useId();
  const accept = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    accept.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        data-testid="custom-design-consent"
        className="w-full max-w-md rounded-dialog border border-line bg-surface-1 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start gap-3">
          <Unofficial />
          <h2 id={title} className="flex-1 font-semibold">
            {t('appearance.customDesigns.consent.title')}
          </h2>
          <button
            type="button"
            className="text-ink-3 hover:text-ink-1"
            onClick={onCancel}
            aria-label={t('common.close')}
          >
            <X size={18} />
          </button>
        </div>
        <p className="text-sm text-ink-2">{t('appearance.customDesigns.consent.body', { name })}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border-2 border-ink-1 px-3.5 py-1 text-sm font-bold text-ink-1 hover:bg-ink-1 hover:text-page"
          >
            {t('appearance.customDesigns.consent.cancel')}
          </button>
          <button
            ref={accept}
            type="button"
            onClick={onAccept}
            className="rounded-full border-2 border-ink-1 bg-ink-1 px-3.5 py-1 text-sm font-bold text-page"
          >
            {t('appearance.customDesigns.consent.accept')}
          </button>
        </div>
      </div>
    </div>
  );
}
