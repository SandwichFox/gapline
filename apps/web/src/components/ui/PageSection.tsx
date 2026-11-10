// Pieces of the pages built like formula1.com's: sections under big headings, and capsule links.

import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** A section of the page under a big heading, as formula1.com's, with a link to more at its end. */
export function Section({
  title,
  note,
  more,
  testId,
  children,
}: {
  title: string;
  note?: string;
  more?: ReactNode;
  testId: string;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0" data-testid={testId}>
      <div className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-1">
        <h2 className="section-title">{title}</h2>
        {note ? <span className="text-sm text-ink-2">{note}</span> : null}
        {more ? <span className="ml-auto">{more}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** "View all", as formula1.com's sections end their heading. */
export function MoreLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="text-sm font-bold whitespace-nowrap hover:underline">
      {children}
    </Link>
  );
}

export function PillLink({
  to,
  primary,
  light,
  onClick,
  children,
}: {
  to: string;
  primary?: boolean;
  /** On a coloured card: white, the primary one filled. */
  light?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  const look = light
    ? primary
      ? 'border-white bg-white text-black'
      : 'border-white text-white hover:bg-white hover:text-black'
    : primary
      ? 'border-accent bg-accent text-white'
      : 'border-ink-1 text-ink-1 hover:bg-ink-1 hover:text-page';
  return (
    <Link
      to={to}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border-2 px-4 py-1.5 text-sm font-bold ${look}`}
    >
      {children}
    </Link>
  );
}

/** A pill that downloads a file, like PillLink. */
export function PillDownload({
  href,
  testId,
  light,
  children,
}: {
  href: string;
  testId?: string;
  /** On a coloured card: white. */
  light?: boolean;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      download
      data-testid={testId}
      className={`inline-flex items-center gap-1.5 rounded-full border-2 px-4 py-1.5 text-sm font-bold ${light ? 'border-white text-white hover:bg-white hover:text-black' : 'border-ink-1 text-ink-1 hover:bg-ink-1 hover:text-page'}`}
    >
      {children}
    </a>
  );
}
