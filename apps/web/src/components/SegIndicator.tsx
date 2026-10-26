// The glass pill behind the active item of a segmented group (`seg`), sliding from item to item
// with a slight overshoot, like a liquid-glass tab bar. Only the glass design shows it; the classic
// design marks the active item itself.

import { useEffect, useRef, useState } from 'react';

const ACTIVE =
  ':scope > [aria-current="page"], :scope > [aria-pressed="true"], :scope > [aria-checked="true"], :scope > [aria-selected="true"]';

export function SegIndicator() {
  const self = useRef<HTMLSpanElement | null>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number }>();
  // No sliding in from nowhere: the first placement is immediate.
  const [placed, setPlaced] = useState(false);

  useEffect(() => {
    const group = self.current?.parentElement;
    if (!group) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const active = group.querySelector<HTMLElement>(ACTIVE);
        setBox(
          active
            ? { x: active.offsetLeft, y: active.offsetTop, w: active.offsetWidth, h: active.offsetHeight }
            : undefined,
        );
      });
    };
    measure();
    const mutations = new MutationObserver(measure);
    mutations.observe(group, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-current', 'aria-pressed', 'aria-checked', 'aria-selected', 'class'],
    });
    const sizes = new ResizeObserver(measure);
    sizes.observe(group);
    return () => {
      cancelAnimationFrame(frame);
      mutations.disconnect();
      sizes.disconnect();
    };
  }, []);

  useEffect(() => {
    if (box && !placed) requestAnimationFrame(() => setPlaced(true));
  }, [box, placed]);

  return (
    <span
      ref={self}
      aria-hidden
      data-testid="seg-indicator"
      className={`seg-indicator ${placed ? '' : 'seg-indicator-instant'}`}
      style={
        box ? { transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: box.h } : { opacity: 0 }
      }
    />
  );
}
