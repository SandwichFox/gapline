import { selectDriverRows } from '@gapline/core';
import { Command } from 'cmdk';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useServerStatus } from '../../lib/data/api';
import { connection } from '../../lib/session/connection';
import { fullscreenSupported, toggleFullscreen } from '../../lib/ui/fullscreen';
import { useGameSessions, useIsGame } from '../../lib/data/game';
import { PANEL_IDS, PRESET_IDS, useLayout } from '../../lib/ui/layout';
import { useSettings } from '../../lib/ui/settings';
import { copyShareLink } from '../../lib/ui/share';
import { useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
// Not the panels' registry, nor the replay player: either would bring the whole dashboard into the
// app's first load, which every page waits for. (A panel's title is `panels.<id>`.)
import { replayActions, SPEEDS } from '../../lib/session/replay-actions';
import { baseTheme } from '../../lib/ui/themes';
import { LANGUAGE_NAMES, LANGUAGES } from '../../i18n/languages';

export function CommandPalette({
  open,
  onOpenChange,
  onHelp,
  onSync,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onHelp: () => void;
  onSync: () => void;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const state = useSession((s) => s.state);
  const mode = useSession((s) => s.mode);
  // Lining up with the TV is for F1's broadcast, not the game.
  const game = useIsGame();
  const hasGame = (useGameSessions().data?.length ?? 0) > 0;
  const adminEnabled = useServerStatus().data?.adminEnabled;
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const { select, openDrawer, setCompare, setStrategy } = useUi();
  const settings = useSettings();
  const layout = useLayout();
  const shown = new Set(layout.placements.map((p) => p.i));

  const run = (fn: () => void) => () => {
    fn();
    onOpenChange(false);
    setSearch('');
  };
  const lapMatch = /^(?:lap|runde|l)\s*(\d{1,3})$/i.exec(search.trim());
  const typing = search.trim().length > 0;

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label={t('palette.title')}
      overlayClassName="fixed inset-0 z-50 bg-black/50"
      contentClassName="fixed top-[12vh] left-1/2 z-50 w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-dialog border border-line bg-surface-1 text-ink-1 shadow-2xl"
    >
      <Command.Input
        value={search}
        onValueChange={setSearch}
        placeholder={t('palette.placeholder')}
        className="w-full border-b border-line bg-transparent px-4 py-3 text-sm outline-none placeholder:text-ink-3"
      />
      <Command.List className="scroll-thin max-h-[60vh] overflow-auto p-1.5 text-sm [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[0.625rem] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-ink-3 [&_[cmdk-group-heading]]:uppercase [&_[cmdk-item]]:flex [&_[cmdk-item]]:cursor-pointer [&_[cmdk-item]]:items-center [&_[cmdk-item]]:gap-2 [&_[cmdk-item]]:rounded-md [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-1.5 [&_[cmdk-item][data-selected=true]]:bg-surface-3">
        <Command.Empty className="px-3 py-6 text-center text-ink-3">{t('palette.empty')}</Command.Empty>

        {mode === 'replay' && lapMatch ? (
          <Command.Group heading={t('palette.replay')}>
            <Command.Item value={search} onSelect={run(() => replayActions.seekToLap(Number(lapMatch[1])))}>
              {t('palette.goToLap', { lap: lapMatch[1] })}
            </Command.Item>
          </Command.Group>
        ) : null}

        {rows.length ? (
          <Command.Group heading={t('palette.drivers')}>
            {rows.map((r) => (
              <Command.Item
                key={`d${r.num}`}
                value={`driver ${r.tla} ${r.name} ${r.team} ${r.num}`}
                onSelect={run(() => openDrawer(r.num))}
              >
                <span className="h-3.5 w-1 rounded-sm" style={{ background: r.color }} />
                <span className="w-9 font-bold">{r.tla}</span>
                <span className="text-ink-2">{r.name}</span>
                <span className="ml-auto text-xs text-ink-3">{r.position ? `P${r.position}` : ''}</span>
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}

        {typing && rows.length ? (
          <Command.Group heading={t('palette.focus')}>
            {rows.map((r) => (
              <Command.Item
                key={`c${r.num}`}
                value={`compare ${r.tla} ${r.name}`}
                onSelect={run(() => setCompare(r.num))}
              >
                {t('palette.compareWith', { tla: r.tla })}
              </Command.Item>
            ))}
            {rows.map((r) => (
              <Command.Item
                key={`w${r.num}`}
                value={`wheel of doom pit ${r.tla} ${r.name}`}
                onSelect={run(() => {
                  select(r.num);
                  setStrategy({ strategyDriver: r.num });
                  layout.applyPreset('strategy');
                })}
              >
                {t('palette.wheelFor', { tla: r.tla })}
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}

        {mode === 'replay' ? (
          <Command.Group heading={t('palette.replay')}>
            <Command.Item value="play pause" onSelect={run(replayActions.toggle)}>
              {t('palette.playPause')}
            </Command.Item>
            {SPEEDS.map((s) => (
              <Command.Item
                key={s}
                value={`speed ${s}x`}
                onSelect={run(() => connection.send({ type: 'speed', speed: s }))}
              >
                {t('palette.speed', { s })}
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}

        <Command.Group heading={t('palette.share')}>
          <Command.Item value="copy share link" onSelect={run(() => void copyShareLink())}>
            {mode === 'replay' ? t('palette.copyMoment') : t('palette.copyLink')}
          </Command.Item>
          {mode === 'live' && !game ? (
            <Command.Item value="broadcast sync delay tv" onSelect={run(onSync)}>
              {t('palette.sync')}
            </Command.Item>
          ) : null}
        </Command.Group>

        <Command.Group heading={t('palette.layout')}>
          {PRESET_IDS.map((id) => (
            <Command.Item
              key={id}
              value={`layout preset ${id} ${t(`layout.preset.${id}`)}`}
              onSelect={run(() => layout.applyPreset(id))}
            >
              {t('palette.preset', { name: t(`layout.preset.${id}`) })}
            </Command.Item>
          ))}
          {layout.userPresets.map((u) => (
            <Command.Item
              key={u.id}
              value={`layout my preset ${u.name}`}
              onSelect={run(() => layout.applyUserPreset(u.id))}
            >
              {t('palette.preset', { name: u.name })}
            </Command.Item>
          ))}
          {fullscreenSupported() ? (
            <Command.Item value="fullscreen full screen" onSelect={run(toggleFullscreen)}>
              {t('layout.fullscreen')}
            </Command.Item>
          ) : null}
          <Command.Item
            value="customise layout edit"
            onSelect={run(() => layout.setEditing(!layout.editing))}
          >
            {layout.editing ? t('layout.done') : t('layout.customize')}
          </Command.Item>
          {typing
            ? PANEL_IDS.map((id) => (
                <Command.Item
                  key={id}
                  value={`panel ${t(`panels.${id}`)}`}
                  onSelect={run(() => layout.togglePanel(id))}
                >
                  {shown.has(id)
                    ? t('palette.hidePanel', { name: t(`panels.${id}`) })
                    : t('palette.showPanel', { name: t(`panels.${id}`) })}
                </Command.Item>
              ))
            : null}
        </Command.Group>

        <Command.Group heading={t('palette.preferences')}>
          {LANGUAGES.filter((l) => l !== i18n.language).map((l) => (
            <Command.Item
              key={l}
              value={`language sprache idioma langue lingua ${LANGUAGE_NAMES[l]}`}
              onSelect={run(() => settings.set({ language: l }))}
            >
              {t('palette.language', { name: LANGUAGE_NAMES[l] })}
            </Command.Item>
          ))}
          <Command.Item
            value="theme dark light"
            onSelect={run(() =>
              settings.set({ theme: baseTheme(settings.theme) === 'dark' ? 'light' : 'dark' }),
            )}
          >
            {t('palette.theme')}
          </Command.Item>
          <Command.Item
            value="units speed kmh mph"
            onSelect={run(() => settings.set({ speedUnit: settings.speedUnit === 'kmh' ? 'mph' : 'kmh' }))}
          >
            {t('palette.speedUnit', { unit: settings.speedUnit === 'kmh' ? 'mph' : 'km/h' })}
          </Command.Item>
          <Command.Item
            value="units temperature celsius fahrenheit"
            onSelect={run(() => settings.set({ tempUnit: settings.tempUnit === 'c' ? 'f' : 'c' }))}
          >
            {t('palette.tempUnit', { unit: settings.tempUnit === 'c' ? '°F' : '°C' })}
          </Command.Item>
          <Command.Item
            value="time zone local track"
            onSelect={run(() =>
              settings.set({ timeZone: settings.timeZone === 'local' ? 'track' : 'local' }),
            )}
          >
            {settings.timeZone === 'local' ? t('palette.trackTime') : t('palette.localTime')}
          </Command.Item>
          <Command.Item
            value="race control chime sound"
            onSelect={run(() => settings.set({ rcChime: !settings.rcChime }))}
          >
            {settings.rcChime ? t('palette.chimeOff') : t('palette.chimeOn')}
          </Command.Item>
        </Command.Group>

        <Command.Group heading={t('palette.go')}>
          {[
            ['/home', 'nav.home'],
            ['/', 'nav.live'],
            ['/replays', 'nav.replays'],
            ['/schedule', 'nav.schedule'],
            ['/standings', 'nav.standings'],
            ['/season', 'nav.season'],
            ['/drivers', 'nav.drivers'],
            ['/drivers/compare', 'driverCompare.title'],
            ['/drivers/consistency', 'consistency.title'],
            ['/teams', 'nav.teams'],
            ['/teams/pitstops', 'pitSeason.title'],
            ['/analysis', 'nav.analysis'],
            ...(hasGame ? [['/f1-25', 'nav.game'] as const] : []),
            ['/settings', 'nav.settings'],
            ...(adminEnabled ? [['/admin', 'admin.title'] as const] : []),
            ['/stream', 'stream.title'],
          ].map(([to, key]) => (
            <Command.Item key={to} value={`go ${t(key!)}`} onSelect={run(() => void navigate(to!))}>
              {t(key!)}
            </Command.Item>
          ))}
          <Command.Item value="keyboard shortcuts help" onSelect={run(onHelp)}>
            {t('shortcuts.title')}
          </Command.Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
