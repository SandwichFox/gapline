import { useTranslation } from 'react-i18next';
import { DESIGN_IDS, type DesignId } from '../../lib/ui/designs';
import { useSettings } from '../../lib/ui/settings';

/**
 * A small picture of the dashboard in a design: the site header, the session's bar and two panels.
 * F1 has the session on one line under a striped header; Broadcast a two-line strip, its layouts as
 * tabs, and rounder panels; Studio a light sidebar and white cards. Drawn in each design's own
 * colours whatever the theme, like the theme cards.
 */
function Preview({ design }: { design: DesignId }) {
  if (design === 'studio') return <StudioPreview />;
  const broadcast = design === 'broadcast';
  const line = 'block h-0.5 rounded-full bg-[#cdcdcd]';
  return (
    <span className="relative block h-20 overflow-hidden rounded-md bg-[#15151e]">
      <span
        className="absolute inset-x-0 top-0 flex h-3 items-center gap-1 px-1.5"
        style={{
          background: broadcast
            ? '#0b0b0f'
            : 'repeating-linear-gradient(120deg, transparent 0 10px, rgb(255 255 255 / 0.06) 10px 14px), #15151e',
        }}
      >
        <span className="h-1.5 w-1 -skew-x-12 rounded-[1px] bg-accent" />
        {broadcast ? <span className="h-1 w-3 rounded-[1px] bg-white/85" /> : null}
        <span className="ml-1 flex gap-1">
          {[0, 1, 2].map((i) => (
            <span key={i} className={`h-0.5 w-2 rounded-full ${i === 1 ? 'bg-white' : 'bg-white/40'}`} />
          ))}
        </span>
      </span>
      {broadcast ? (
        <>
          <span className="absolute inset-x-0 top-3 flex h-3 items-center gap-1 bg-[#1f1f27] px-1.5">
            <span className="h-1 w-6 rounded-[1px] bg-white" />
            <span className="h-1.5 w-1.5 rounded-[1px] bg-white" />
            <span className="h-1.5 w-2.5 rounded-[1px] bg-[#28973e]" />
          </span>
          <span className="absolute inset-x-0 top-6 flex h-2.5 items-end gap-1.5 border-t border-[#303037] bg-[#1f1f27] px-1.5 pb-0.5">
            <span className="h-0.5 w-2.5 rounded-full bg-accent" />
            <span className="h-0.5 w-2.5 rounded-full bg-white/35" />
            <span className="h-0.5 w-2.5 rounded-full bg-white/35" />
          </span>
        </>
      ) : (
        <span className="absolute inset-x-0 top-3 flex h-4 items-center gap-1 bg-[#1f1f27] px-1.5">
          <span className="h-1 w-5 rounded-[1px] bg-white" />
          <span className="h-1.5 w-2.5 rounded-[1px] bg-[#28973e]" />
          <span className="ml-auto h-0.5 w-4 rounded-full bg-white/40" />
        </span>
      )}
      <span
        className={`absolute top-10 bottom-1.5 left-1.5 flex w-[56%] flex-col gap-1 bg-[#1f1f27] p-1 ${broadcast ? 'rounded' : 'rounded-sm'}`}
      >
        {[0.9, 0.7, 0.8].map((w, i) => (
          <span key={i} className={line} style={{ width: `${w * 100}%`, opacity: 0.8 }} />
        ))}
      </span>
      <span
        className={`absolute top-10 right-1.5 bottom-1.5 w-[34%] bg-[#1f1f27] ${broadcast ? 'rounded' : 'rounded-sm'}`}
      />
    </span>
  );
}

/** Studio: warm paper, a white sidebar with the page shown in black, the session over a line of progress. */
function StudioPreview() {
  const line = 'block h-0.5 rounded-full bg-[#d6d0c6]';
  return (
    <span className="relative block h-20 overflow-hidden rounded-md bg-[#f3f0eb]">
      <span className="absolute inset-y-0 left-0 flex w-[22%] flex-col gap-1 border-r border-[#e7e2d9] bg-white px-1 pt-1.5">
        <span className="h-1 w-3 rounded-[1px] bg-accent" />
        <span className="mt-1 h-1.5 rounded-sm bg-[#18171c]" />
        {[0, 1, 2].map((i) => (
          <span key={i} className={line} style={{ width: `${80 - i * 15}%` }} />
        ))}
      </span>
      <span className="absolute top-0 right-0 left-[22%] flex h-7 flex-col justify-center gap-1 border-b border-[#e7e2d9] bg-white px-1.5">
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-2 rounded-full bg-accent" />
          <span className="h-1 w-6 rounded-[1px] bg-[#18171c]" />
          <span className="ml-auto h-1.5 w-3 rounded-full bg-[#dcfce7]" />
        </span>
        <span className="block h-0.5 rounded-full bg-[#ece8e1]">
          <span className="block h-full w-3/5 rounded-full bg-[#18171c]" />
        </span>
      </span>
      <span className="absolute top-9 bottom-1.5 left-[25%] flex w-[42%] flex-col gap-1 rounded-md bg-white p-1">
        {[0.9, 0.7, 0.8].map((w, i) => (
          <span key={i} className={line} style={{ width: `${w * 100}%` }} />
        ))}
      </span>
      <span className="absolute top-9 right-1.5 bottom-1.5 w-[28%] rounded-md bg-white" />
    </span>
  );
}

/** The designs as cards, each with a small picture and what it changes; choosing one ends a custom design. */
export function DesignPicker() {
  const { t } = useTranslation();
  // While a custom design is in use, none of these is the design chosen.
  const design = useSettings((s) => (s.customDesign ? undefined : s.design));
  const set = useSettings((s) => s.set);
  return (
    <div className="flex max-w-full flex-wrap gap-2" role="radiogroup" data-testid="design-picker">
      {DESIGN_IDS.map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={design === id}
          aria-label={t(`appearance.designs.${id}`)}
          onClick={() => set({ design: id, customDesign: undefined })}
          className={`flex w-[15rem] max-w-full flex-col gap-1.5 rounded-lg border p-1.5 text-left ${
            design === id ? 'border-ink-1 bg-surface-3' : 'border-line bg-surface-2 hover:border-ink-3'
          }`}
        >
          <Preview design={id} />
          <span className="px-0.5">
            <span className={`block text-sm ${design === id ? 'font-semibold text-ink-1' : 'text-ink-1'}`}>
              {t(`appearance.designs.${id}`)}
            </span>
            <span className="block text-xs leading-snug text-ink-3">{t(`appearance.designHints.${id}`)}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
