import {
  Bookmark,
  Check,
  ChevronDown,
  LayoutGrid,
  Link2,
  Maximize,
  Minimize,
  Pencil,
  Save,
  Trash2,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useFullscreen } from '../../lib/ui/fullscreen';
import { MAX_USER_PRESETS, PANEL_IDS, PRESET_IDS, useLayout, type PresetId } from '../../lib/ui/layout';
import { isNewDesign } from '../../lib/ui/designs';
import { useSettings } from '../../lib/ui/settings';
import { copyShareLink } from '../../lib/ui/share';
import { PANELS } from '../../panels/registry';
import { PillSelect } from '../ui/PillSelect';

export function LayoutToolbar() {
  const { t } = useTranslation();
  const { preset, placements, userPresets, editing, applyPreset, applyUserPreset, setEditing, togglePanel } =
    useLayout();
  const fullscreen = useFullscreen();
  // The Broadcast design gives the tools a line of their own, where the presets fit as tabs.
  const tabs = useSettings((s) => isNewDesign(s.design));
  const shown = new Set(placements.map((p) => p.i));
  return (
    <div className="relative flex flex-wrap items-center gap-1" data-testid="layout-toolbar">
      {/* Five buttons only fit next to the session's numbers on wide screens: a menu elsewhere. */}
      <PillSelect
        className={tabs ? 'lg:hidden' : '2xl:hidden'}
        icon={<LayoutGrid size={14} aria-hidden />}
        value={preset}
        onChange={(e) => {
          const v = e.target.value;
          if (v.startsWith('user:')) applyUserPreset(v.slice(5));
          else applyPreset(v as PresetId);
        }}
        aria-label={t('layout.presets')}
        data-testid="preset-select"
      >
        {preset === 'custom' ? (
          <option value="custom" disabled>
            {t('layout.custom')}
          </option>
        ) : null}
        {PRESET_IDS.map((id) => (
          <option key={id} value={id}>
            {t(`layout.preset.${id}`)}
          </option>
        ))}
        {userPresets.length ? (
          <optgroup label={t('layout.mine')}>
            {userPresets.map((u) => (
              <option key={u.id} value={`user:${u.id}`}>
                {u.name}
              </option>
            ))}
          </optgroup>
        ) : null}
      </PillSelect>
      {tabs ? (
        <span className="layout-label hidden text-[0.625rem] font-semibold tracking-widest text-ink-3 uppercase lg:inline">
          {t('palette.layout')}
        </span>
      ) : (
        <LayoutGrid size={14} className="hidden text-ink-3 2xl:block" aria-hidden />
      )}
      <div
        className={`seg preset-tabs hidden rounded-md bg-surface-2 p-1 ${tabs ? 'lg:flex' : '2xl:flex'}`}
        role="group"
        aria-label={t('layout.presets')}
      >
        {PRESET_IDS.map((id, i) => (
          <button
            key={id}
            type="button"
            title={`${t(`layout.preset.${id}`)} (${i + 1})`}
            aria-pressed={preset === id}
            onClick={() => applyPreset(id)}
            className={`rounded px-2.5 py-1 text-xs ${preset === id ? 'bg-ink-1 text-page' : 'text-ink-2 hover:text-ink-1'}`}
          >
            {t(`layout.preset.${id}`)}
          </button>
        ))}
      </div>
      <UserPresetsMenu labelled={tabs} />
      {tabs ? (
        <button
          type="button"
          onClick={() => void copyShareLink()}
          title={t('palette.copyLink')}
          data-testid="share-link"
          className="share-link inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs whitespace-nowrap text-ink-2 hover:bg-surface-2"
        >
          <Link2 size={13} aria-hidden />
          <span className="max-lg:sr-only">{t('palette.share')}</span>
        </button>
      ) : null}
      <button
        type="button"
        data-testid="customise"
        onClick={() => setEditing(!editing)}
        aria-pressed={editing}
        title={editing ? t('layout.done') : t('layout.customize')}
        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs whitespace-nowrap ${editing ? 'bg-ink-1 text-page' : 'text-ink-2 hover:bg-surface-2'}`}
      >
        {editing ? <Check size={13} /> : <Pencil size={13} />}
        {/* Only the icon where the bar is short of room, until editing has to be ended. */}
        <span className={editing ? '' : 'max-xl:sr-only'}>
          {editing ? t('layout.done') : t('layout.customize')}
        </span>
      </button>
      {editing ? (
        <details data-testid="panel-picker">
          <summary className="cursor-pointer list-none rounded-md px-2 py-1 text-xs whitespace-nowrap text-ink-2 hover:bg-surface-2">
            {t('layout.panels')} ({shown.size})
          </summary>
          {/* Anchored to the toolbar, so it stays on screen wherever the toolbar wraps. */}
          <div className="absolute top-full right-0 z-40 mt-1 w-56 rounded-menu border border-line bg-surface-2 p-1 shadow-xl">
            {PANEL_IDS.map((id) => (
              <label
                key={id}
                className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-surface-3"
              >
                <input type="checkbox" checked={shown.has(id)} onChange={() => togglePanel(id)} />
                {t(PANELS[id].title)}
              </label>
            ))}
          </div>
        </details>
      ) : null}
      {fullscreen.supported ? (
        <button
          type="button"
          onClick={fullscreen.toggle}
          aria-pressed={fullscreen.active}
          title={`${t('layout.fullscreen')} (F)`}
          aria-label={t('layout.fullscreen')}
          data-testid="fullscreen-toggle"
          className="rounded-md p-1 text-ink-2 hover:bg-surface-2 hover:text-ink-1"
        >
          {fullscreen.active ? <Minimize size={14} /> : <Maximize size={14} />}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Layouts saved under a name: apply, save the current layout, rename, overwrite, delete. Its name
 * shows next to the bookmark while one is in use, or always (`labelled`) where there is room.
 */
function UserPresetsMenu({ labelled = false }: { labelled?: boolean }) {
  const { t } = useTranslation();
  const layout = useLayout();
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string }>();
  const details = useRef<HTMLDetailsElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const full = layout.userPresets.length >= MAX_USER_PRESETS;
  const active = layout.userPresets.find((u) => layout.preset === `user:${u.id}`);
  const save = () => {
    if (layout.saveUserPreset(name)) setName('');
  };
  return (
    <>
      <details ref={details} data-testid="user-presets">
        <summary
          title={t('layout.mine')}
          className={`inline-flex cursor-pointer list-none items-center gap-1 rounded-md px-2 py-1 text-xs whitespace-nowrap hover:bg-surface-2 ${
            active ? 'text-ink-1' : 'text-ink-2'
          }`}
        >
          <Bookmark size={13} fill={active ? 'currentColor' : 'none'} className="presets-icon" />
          {/* Only the icon until a saved layout is in use, to keep the header on one line (named on
            the Broadcast design's line of tools, where there is room, as a menu among the tabs). */}
          <span className={active ? '' : labelled ? 'max-lg:sr-only' : 'sr-only'}>
            {active?.name ?? t('layout.mine')}
          </span>
          {labelled ? <ChevronDown size={12} aria-hidden className="presets-chevron max-lg:hidden" /> : null}
        </summary>
        <div className="absolute top-full right-0 z-40 mt-1 w-72 rounded-menu border border-line bg-surface-2 p-1 text-sm shadow-xl">
          {layout.userPresets.length ? null : (
            <p className="px-2 py-1.5 text-xs text-ink-3">{t('layout.noMine')}</p>
          )}
          <ul>
            {layout.userPresets.map((u, i) => (
              <li key={u.id} className="flex items-center gap-1 rounded hover:bg-surface-3">
                {renaming?.id === u.id ? (
                  <form
                    className="flex-1 px-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      layout.renameUserPreset(u.id, renaming.name);
                      setRenaming(undefined);
                    }}
                  >
                    <input
                      autoFocus
                      value={renaming.name}
                      maxLength={40}
                      onChange={(e) => setRenaming({ id: u.id, name: e.target.value })}
                      onBlur={() => setRenaming(undefined)}
                      aria-label={t('layout.rename')}
                      className="w-full rounded border border-line bg-surface-1 px-1.5 py-0.5"
                    />
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => layout.applyUserPreset(u.id)}
                    onDoubleClick={() => setRenaming({ id: u.id, name: u.name })}
                    aria-pressed={layout.preset === `user:${u.id}`}
                    className={`min-w-0 flex-1 truncate px-2 py-1 text-left ${
                      layout.preset === `user:${u.id}` ? 'font-semibold' : ''
                    }`}
                  >
                    {u.name}
                    {i < 4 ? <span className="ml-1.5 text-xs text-ink-3">({i + 6})</span> : null}
                  </button>
                )}
                <IconButton
                  label={t('layout.rename')}
                  onClick={() => setRenaming({ id: u.id, name: u.name })}
                >
                  <Pencil size={12} />
                </IconButton>
                <IconButton label={t('layout.overwrite')} onClick={() => layout.overwriteUserPreset(u.id)}>
                  <Save size={12} />
                </IconButton>
                <IconButton label={t('layout.delete')} onClick={() => layout.deleteUserPreset(u.id)}>
                  <Trash2 size={12} />
                </IconButton>
              </li>
            ))}
          </ul>
          <form
            className="mt-1 flex gap-1 border-t border-line px-1 pt-1.5 pb-0.5"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              ref={nameInput}
              value={name}
              maxLength={40}
              disabled={full}
              onChange={(e) => setName(e.target.value)}
              placeholder={full ? t('layout.mineFull', { n: MAX_USER_PRESETS }) : t('layout.saveAsName')}
              aria-label={t('layout.saveAsName')}
              className="min-w-0 flex-1 rounded border border-line bg-surface-1 px-1.5 py-0.5"
            />
            <button
              type="submit"
              disabled={full || !name.trim()}
              className="rounded bg-ink-1 px-2 py-0.5 text-xs text-page disabled:opacity-40"
            >
              {t('layout.saveAs')}
            </button>
          </form>
        </div>
      </details>
      {labelled ? (
        <button
          type="button"
          data-testid="save-layout"
          onClick={() => {
            if (details.current) details.current.open = true;
            requestAnimationFrame(() => nameInput.current?.focus());
          }}
          className="save-layout hidden items-center gap-1 rounded-md px-2 py-1 text-xs whitespace-nowrap text-ink-2 hover:bg-surface-2 lg:inline-flex"
        >
          <Save size={13} aria-hidden />
          {t('layout.saveAs')}
        </button>
      ) : null}
    </>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="rounded p-1 text-ink-3 hover:bg-surface-1 hover:text-ink-1"
    >
      {children}
    </button>
  );
}
