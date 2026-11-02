// Gapline's Interval mark: two offset brackets, with the gap between them as the symbol.
// scripts/icons.mjs draws the favicon and the app's and the extension's icons from the same path;
// apps/extension/src/page.ts has a copy.

export const MARK_VIEWBOX = '0 0 76.12 70';
/** Drawn upright; MARK_TRANSFORM adds the lean and places the bounds at the origin. */
export const MARK_PATH = 'M42 25H22L16 31V79L22 85H42V71H30V39H42ZM58 15H78L84 21V69L78 75H58V61H70V29H58Z';
export const MARK_TRANSFORM = 'matrix(1 0 -0.14 1 -4.94 -15)';

/** The mark in the text colour. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox={MARK_VIEWBOX} className={className} aria-hidden>
      <path d={MARK_PATH} transform={MARK_TRANSFORM} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
