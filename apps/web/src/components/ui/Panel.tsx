import { createContext, useContext, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** The room in a panel's header beside its title, for what the panel's content puts up there. */
const PanelHead = createContext<HTMLElement | null>(null);

/**
 * The header of the panel around, for content that puts its controls beside the title (the
 * Broadcast design's view tabs and map controls); null outside a panel, to show them in place.
 */
export function usePanelHead(): HTMLElement | null {
  return useContext(PanelHead);
}

/** Its children in the given panel header (from usePanelHead). */
export function InPanelHead({ head, children }: { head: HTMLElement; children: ReactNode }) {
  return createPortal(children, head);
}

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
  const [head, setHead] = useState<HTMLElement | null>(null);
  return (
    <section
      data-testid={testId}
      className={`flex min-h-0 min-w-0 flex-col overflow-hidden rounded-panel border border-line bg-surface-1 ${className}`}
    >
      <header className="panel-head flex h-11 shrink-0 items-center gap-2 border-b border-line px-4">
        <h2 className="panel-title truncate">{title}</h2>
        <div ref={setHead} className="panel-head-tools flex min-w-0 items-center gap-2 empty:hidden" />
        <div className="ml-auto flex items-center gap-1">{actions}</div>
      </header>
      <PanelHead.Provider value={head}>
        <div className={`scroll-thin relative min-h-0 flex-1 overflow-auto ${bodyClassName}`}>{children}</div>
      </PanelHead.Provider>
    </section>
  );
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
