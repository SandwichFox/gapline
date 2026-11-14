// The red line under the page shown in the site header and over it in the tab bar. It is one
// line for the whole bar, so when another page is chosen it slides over to that page's link
// instead of jumping. The first time it appears (and with reduced motion) it is put in place
// without sliding.

import { useLayoutEffect, useRef } from 'react';

type Box = Pick<DOMRect, 'left' | 'width'>;

/** Where the indicator goes, relative to its bar, or null when no page link is shown there. */
export function indicatorBox(bar: Box, link: Box | undefined): { x: number; width: number } | null {
  if (!link || link.width === 0) return null;
  return { x: link.left - bar.left, width: link.width };
}

/**
 * Put inside a positioned bar of page links. `watch` is what can change which link is current,
 * such as the path; the line follows the link with `aria-current="page"` that is visible.
 */
export function NavIndicator({ watch, className = '' }: { watch: unknown; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const line = ref.current;
    const bar = line?.parentElement;
    if (!line || !bar) return;
    let frame = 0;
    const place = () => {
      const current = [...bar.querySelectorAll<HTMLElement>('[aria-current="page"]')].find(
        (el) => el.getClientRects().length > 0,
      );
      const box = indicatorBox(bar.getBoundingClientRect(), current?.getBoundingClientRect());
      if (!box) {
        line.dataset.state = 'hidden';
        return;
      }
      line.style.setProperty('--nav-x', `${box.x}px`);
      line.style.setProperty('--nav-w', `${box.width}px`);
      if (line.dataset.state !== 'shown') {
        // Appearing: in place at once, sliding only from then on.
        line.dataset.state = 'placing';
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            if (line.dataset.state === 'placing') line.dataset.state = 'shown';
          });
        });
      }
    };
    place();
    // Fonts arriving, the window resizing or a link's label changing move the links.
    const resize = new ResizeObserver(place);
    resize.observe(bar);
    for (const link of bar.children) if (link !== line) resize.observe(link);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [watch]);

  return (
    <span
      ref={ref}
      aria-hidden
      data-testid="nav-indicator"
      data-state="hidden"
      className={`nav-indicator ${className}`}
    />
  );
}
