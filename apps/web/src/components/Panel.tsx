import type { ReactNode, UIEvent } from 'react';

export function Panel({
  title,
  actions,
  children,
  className = '',
  bodyClassName = '',
  testId,
}: {
  title: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  testId?: string;
}) {
  return (
    <section
      data-testid={testId}
      className={`flex min-h-0 min-w-0 flex-col overflow-hidden glass rounded-panel border border-line bg-surface-1 ${className}`}
    >
      <header className="panel-head flex h-11 shrink-0 items-center gap-2 border-b border-line px-4">
        <h2 className="panel-title truncate text-xs font-semibold tracking-wide text-ink-2 uppercase">
          {title}
        </h2>
        <div className="ml-auto flex items-center gap-1">{actions}</div>
      </header>
      <div
        onScroll={markScrolled}
        className={`scroll-thin relative min-h-0 flex-1 overflow-auto ${bodyClassName}`}
      >
        {children}
      </div>
    </section>
  );
}

/** Marks a scroll box once it is scrolled down, for the sticky heads in it (`panel-sticky`). */
export function markScrolled(e: UIEvent<HTMLElement>) {
  e.currentTarget.toggleAttribute('data-scrolled-y', e.currentTarget.scrollTop > 0);
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-16 items-center justify-center p-4 text-sm text-ink-3">{children}</div>
  );
}

export function Chip({
  active,
  onClick,
  children,
  title,
}: {
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      aria-pressed={active}
      className={`chip rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
        active ? 'bg-ink-1 text-page' : 'text-ink-2 hover:bg-surface-2'
      }`}
    >
      {children}
    </button>
  );
}
