import { ChevronDown } from 'lucide-react';
import type { ReactNode, SelectHTMLAttributes } from 'react';

/** A menu as a capsule, as the bars at the top have them; on glass a small glass pill. */
export function PillSelect({
  icon,
  className = '',
  selectClassName = 'text-xs',
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { icon?: ReactNode; selectClassName?: string }) {
  return (
    <span className={`relative inline-flex items-center ${className}`}>
      {icon ? <span className="pointer-events-none absolute left-2.5 flex text-ink-3">{icon}</span> : null}
      <select
        {...props}
        className={`pill-select appearance-none rounded-full border border-line bg-surface-2 py-1.5 pr-7 text-ink-1 tabular ${icon ? 'pl-7' : 'pl-3'} ${selectClassName}`}
      />
      <ChevronDown size={13} className="pointer-events-none absolute right-2.5 text-ink-3" aria-hidden />
    </span>
  );
}
