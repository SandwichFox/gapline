import { useTranslation } from 'react-i18next';
import {
  ACCENTS,
  DEFAULT_APPEARANCE,
  designRadius,
  PANEL_GAP,
  RADIUS,
  TEXT_SCALE,
} from '../../lib/ui/appearance';
import { useSettings } from '../../lib/ui/settings';
import { CustomDesigns } from '../../components/ui/CustomDesigns';
import { DesignPicker } from '../../components/ui/DesignPicker';
import { ThemePicker } from '../../components/ui/ThemePicker';
import { Button, Choice, Row, Rows, Slider } from './controls';

/** Design, theme, accent, density, sizes; all apply at once. */
export function AppearanceSettings() {
  const { t } = useTranslation();
  const s = useSettings();
  return (
    <Rows>
      <Row label={t('appearance.design')} hint={t('appearance.designHint')} wide>
        <DesignPicker />
      </Row>
      <Row
        label={t('appearance.customDesigns.title')}
        hint={t('appearance.customDesigns.hint')}
        wide
        testId="custom-designs-row"
      >
        <CustomDesigns />
      </Row>
      <Row label={t('settings.theme')} wide>
        <ThemePicker />
      </Row>
      <Row label={t('appearance.accent')}>
        <div className="flex flex-wrap items-center gap-2" data-testid="accent">
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-label={t(`appearance.accents.${a.id}`)}
              title={t(`appearance.accents.${a.id}`)}
              aria-pressed={s.accent.toLowerCase() === a.color}
              onClick={() => s.set({ accent: a.color })}
              className="size-7 rounded-full ring-offset-2 ring-offset-surface-1 aria-pressed:ring-2 aria-pressed:ring-ink-1"
              style={{ background: a.color }}
            />
          ))}
          <label
            className="relative size-7 cursor-pointer overflow-hidden rounded-full border-2 border-dashed border-axis"
            title={t('appearance.custom')}
          >
            <input
              type="color"
              aria-label={t('appearance.custom')}
              value={s.accent}
              onChange={(e) => s.set({ accent: e.target.value })}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </label>
        </div>
      </Row>
      <Row label={t('appearance.density')}>
        <Choice
          label={t('appearance.density')}
          value={s.density}
          options={[
            ['compact', t('appearance.compact')],
            ['normal', t('appearance.normal')],
            ['comfortable', t('appearance.comfortable')],
          ]}
          onChange={(density) => s.set({ density })}
        />
      </Row>
      <Row label={t('appearance.textSize')}>
        <Slider
          label={t('appearance.textSize')}
          value={s.textScale}
          min={TEXT_SCALE.min}
          max={TEXT_SCALE.max}
          step={5}
          onChange={(textScale) => s.set({ textScale })}
          format={(v) => `${v} %`}
        />
      </Row>
      <Row label={t('appearance.corners')}>
        <Slider
          label={t('appearance.corners')}
          value={s.radius ?? designRadius(s.design)}
          min={RADIUS.min}
          max={RADIUS.max}
          step={1}
          onChange={(radius) => s.set({ radius })}
          format={(v) => `${v} px${s.radius === undefined ? ` · ${t('appearance.designDefault')}` : ''}`}
        />
      </Row>
      <Row label={t('appearance.panelGap')}>
        <Slider
          label={t('appearance.panelGap')}
          value={s.panelGap}
          min={PANEL_GAP.min}
          max={PANEL_GAP.max}
          step={1}
          onChange={(panelGap) => s.set({ panelGap })}
          format={(v) => `${v} px`}
        />
      </Row>
      <Row label={t('appearance.reset')} hint={t('settings.resetHint')}>
        <Button onClick={() => s.set({ ...DEFAULT_APPEARANCE, radius: undefined })}>
          {t('appearance.reset')}
        </Button>
      </Row>
    </Rows>
  );
}
