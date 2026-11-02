// Gapline's mark: a heavy italic D (from its days as F1 Dash), led by three speed lines, slanted like the site's
// headlines. scripts/icons.mjs draws the favicon and the app's and the extension's icons from the
// same path; apps/extension/src/page.ts has a copy.

export const MARK_VIEWBOX = '0 0 34.1 20';
/** Drawn upright on a 20-high grid; MARK_TRANSFORM slants it. */
export const MARK_PATH =
  'M2 2.2h9v3.2H2zM0 8.4h11v3.2H0zM4 14.6h7v3.2H4zM13 0h10a10 10 0 0 1 0 20H13zm5.2 5.2v9.6H23a4.8 4.8 0 0 0 0-9.6z';
export const MARK_TRANSFORM = 'matrix(1 0 -0.325 1 3.8 0)';

/** The mark in the text colour. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox={MARK_VIEWBOX} className={className} aria-hidden>
      <path d={MARK_PATH} transform={MARK_TRANSFORM} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
