// The settings' building blocks: a row per setting (what it is, and its control), switches, choices
// and chips. A row's control sits at its end where there's room and under its text where there
// isn't.

import { CheckCircle2, CircleAlert, CircleDashed, CircleX } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

/** Rows with hairlines between them. */
export function Rows({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="settings-rows" data-testid={testId}>
      {children}
    </div>
  );
}

function RowText({ label, hint }: { label: ReactNode; hint?: ReactNode }) {
  return (
    <div className="settings-row-text">
      <div className="font-semibold text-ink-1">{label}</div>
      {hint ? <div className="mt-0.5 text-sm text-ink-3">{hint}</div> : null}
    </div>
  );
}

/** A setting: its name and what it does, and its control (`wide`: under it, the full width). */
export function Row({
  label,
  hint,
  wide = false,
  testId,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  wide?: boolean;
  testId?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`settings-row ${wide ? 'wide' : ''}`} data-testid={testId}>
      <RowText label={label} hint={hint} />
      {children !== undefined ? <div className="settings-row-control">{children}</div> : null}
    </div>
  );
}

/** A setting that is on or off: the whole row switches it. */
export function SwitchRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: ReactNode;
  hint?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="settings-row cursor-pointer">
      <RowText label={label} hint={hint} />
      <span className="settings-row-control">
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
      </span>
    </label>
  );
}

/** One of a few options, as a segmented control. */
export function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** Any of several options, as chips with a tick. */
export function CheckChips<T extends string>({
  options,
  checked,
  onChange,
}: {
  options: readonly (readonly [T, string])[];
  checked: readonly T[];
  onChange: (checked: T[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, text]) => (
        <label key={v} className="check-chip">
          <input
            type="checkbox"
            checked={checked.includes(v)}
            onChange={() => onChange(checked.includes(v) ? checked.filter((x) => x !== v) : [...checked, v])}
          />
          {text}
        </label>
      ))}
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-52 accent-[var(--accent)]"
      />
      <span className="w-24 text-sm text-ink-2 tabular">{format(value)}</span>
    </div>
  );
}

/** A button in the settings' style: an outline capsule, or (`primary`) a filled red one. */
export function Button({
  primary = false,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3.5 py-1 text-sm font-bold whitespace-nowrap disabled:opacity-40 ${
        primary
          ? 'border-accent bg-accent text-white'
          : 'border-ink-1 text-ink-1 enabled:hover:bg-ink-1 enabled:hover:text-page'
      } ${className}`}
    />
  );
}

/** A line with a mark for how it stands: good (`ok`), a warning (`warn`), bad (`bad`) or neither. */
export function StatusLine({
  ok,
  warn,
  bad,
  children,
}: {
  ok?: boolean;
  warn?: boolean;
  bad?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2 text-sm">
      {bad ? (
        <CircleX size={16} className="mt-0.5 shrink-0 text-s-critical" />
      ) : ok ? (
        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-s-good" />
      ) : warn ? (
        <CircleAlert size={16} className="mt-0.5 shrink-0 text-s-warning" />
      ) : (
        <CircleDashed size={16} className="mt-0.5 shrink-0 text-ink-3" />
      )}
      <span>{children}</span>
    </div>
  );
}
