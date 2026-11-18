// The settings: six sections down the side (chips across the top on narrow screens), one at a
// time on a card, each a list of rows.

import { Bell, Info, KeyRound, Palette, SlidersHorizontal, Timer, type LucideIcon } from 'lucide-react';
import { useEffect, useState, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { Hero, HeroBadge } from '../../components/ui/Hero';
import { useServerStatus } from '../../lib/data/api';
import { AboutSettings } from './AboutSettings';
import { AppearanceSettings } from './AppearanceSettings';
import { GeneralSettings } from './GeneralSettings';
import { NotificationSettings } from './NotificationSettings';
import { TimingSettings } from './TimingSettings';
import { TokenSettings } from './TokenSettings';

interface SectionDef {
  id: string;
  title: string;
  icon: LucideIcon;
  Content: ComponentType;
}

/** The ids are what links point at (#notifications, #f1tv-token). */
const SECTIONS: SectionDef[] = [
  { id: 'general', title: 'settings.general', icon: SlidersHorizontal, Content: GeneralSettings },
  { id: 'appearance', title: 'settings.appearance', icon: Palette, Content: AppearanceSettings },
  { id: 'timing', title: 'settings.liveTiming', icon: Timer, Content: TimingSettings },
  { id: 'notifications', title: 'push.title', icon: Bell, Content: NotificationSettings },
  { id: 'f1tv-token', title: 'settings.token', icon: KeyRound, Content: TokenSettings },
  { id: 'about', title: 'settings.about', icon: Info, Content: AboutSettings },
];

export function Settings() {
  const { t } = useTranslation();
  const [active, select] = useSection();
  const build = useServerStatus().data?.build.version;
  return (
    <div className="page flex flex-col gap-6" style={{ maxWidth: '80rem' }} data-testid="settings">
      <Hero
        page
        eyebrow={
          <>
            <HeroBadge>Gapline</HeroBadge>
            {build ? <span>v{build}</span> : null}
          </>
        }
        title={t('settings.title')}
        subtitle={t('settings.subtitle')}
      />
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-10">
        <nav aria-label={t('settings.sections')} className="settings-side-nav">
          {SECTIONS.map(({ id, title, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={active.id === id ? 'page' : undefined}
              onClick={() => select(id)}
            >
              <Icon size={18} />
              {t(title)}
            </button>
          ))}
        </nav>
        <section
          id={active.id}
          aria-label={t(active.title)}
          className="scroll-mt-4 rounded-panel border border-line bg-surface-1 px-5 pb-2 md:px-8"
        >
          <h2 className="section-title flex items-center gap-3 pt-6 pb-2 !text-2xl">
            <span className="settings-section-icon grid size-9 shrink-0 place-items-center rounded-full bg-accent text-white">
              <active.icon size={18} />
            </span>
            {t(active.title)}
          </h2>
          <active.Content />
        </section>
      </div>
    </div>
  );
}

/**
 * The section shown: the one a link points at (#notifications), the token's when the bookmark
 * hands one over, the first otherwise. Choosing one puts it in the address, for reloads.
 */
function useSection(): [SectionDef, (id: string) => void] {
  const { hash, search } = useLocation();
  const navigate = useNavigate();
  const fromHash = SECTIONS.find((s) => s.id === hash.slice(1))?.id;
  const [active, setActive] = useState(
    () => (new URLSearchParams(search).has('token-from') ? 'f1tv-token' : fromHash) ?? 'general',
  );
  useEffect(() => {
    if (fromHash) setActive(fromHash);
  }, [fromHash]);
  const select = (id: string) => {
    setActive(id);
    void navigate({ search, hash: id }, { replace: true });
    // From further down a long section, back up to the new one's start.
    requestAnimationFrame(() => {
      const card = document.getElementById(id);
      if (card && card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' });
    });
  };
  return [SECTIONS.find((s) => s.id === active) ?? SECTIONS[0]!, select];
}
