// The liquid-glass lens: what is behind an element bends at its edges, as through the rim of a
// glass lens. Chromium can filter what is behind an element with SVG (backdrop-filter: url()), but
// only reads a displacement map sized in pixels, so every element gets its own filter, rebuilt when
// its size changes. Elements expose it as --lens; the CSS uses it only where it is switched on.

import { useCallback, useRef } from 'react';

const SVG_NS = 'http://www.w3.org/2000/svg';
let seq = 0;

/**
 * A displacement map for a rounded rectangle: red and green encode the x and y offset (128 = none).
 * Within `band` px of the edge, the backdrop is pulled from further inside, the more the closer to
 * the edge, which magnifies it there like a convex lens.
 */
export function lensMap(width: number, height: number, radius: number, band: number): string {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(w, h);
  const hx = w / 2;
  const hy = h / 2;
  const r = Math.min(radius, hx, hy);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hx;
      const py = y + 0.5 - hy;
      const qx = Math.abs(px) - (hx - r);
      const qy = Math.abs(py) - (hy - r);
      // Distance from the edge, and the outward normal.
      let dist: number;
      let nx = 0;
      let ny = 0;
      if (qx > 0 && qy > 0) {
        const len = Math.hypot(qx, qy) || 1;
        dist = r - len;
        nx = (qx / len) * Math.sign(px);
        ny = (qy / len) * Math.sign(py);
      } else if (qx > qy) {
        dist = r - qx;
        nx = Math.sign(px);
      } else {
        dist = r - qy;
        ny = Math.sign(py);
      }
      const m = dist < band ? (1 - Math.max(0, dist) / band) ** 2 : 0;
      const i = (y * w + x) * 4;
      img.data[i] = 128 - nx * m * 127;
      img.data[i + 1] = 128 - ny * m * 127;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

function defs(doc: Document): SVGDefsElement {
  let svg = doc.getElementById('lens-filters') as SVGSVGElement | null;
  if (!svg) {
    svg = doc.createElementNS(SVG_NS, 'svg');
    svg.id = 'lens-filters';
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
    svg.appendChild(doc.createElementNS(SVG_NS, 'defs'));
    doc.body.appendChild(svg);
  }
  return svg.firstChild as SVGDefsElement;
}

/** Gives an element its own lens filter; returns the clean-up. */
export function attachLens(el: HTMLElement, depth: number): () => void {
  const doc = el.ownerDocument;
  const id = `lens-${++seq}`;
  const filter = doc.createElementNS(SVG_NS, 'filter');
  filter.id = id;
  filter.setAttribute('filterUnits', 'userSpaceOnUse');
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  filter.setAttribute('x', '0');
  filter.setAttribute('y', '0');
  const image = doc.createElementNS(SVG_NS, 'feImage');
  image.setAttribute('x', '0');
  image.setAttribute('y', '0');
  image.setAttribute('preserveAspectRatio', 'none');
  image.setAttribute('result', 'map');
  const displace = doc.createElementNS(SVG_NS, 'feDisplacementMap');
  displace.setAttribute('in', 'SourceGraphic');
  displace.setAttribute('in2', 'map');
  displace.setAttribute('xChannelSelector', 'R');
  displace.setAttribute('yChannelSelector', 'G');
  displace.setAttribute('scale', String(depth * 2));
  filter.append(image, displace);
  defs(doc).appendChild(filter);

  let size = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const update = () => {
    const { width, height } = el.getBoundingClientRect();
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
    const key = `${Math.round(width)}x${Math.round(height)}/${radius}`;
    if (key === size || !width || !height) return;
    size = key;
    for (const node of [filter, image]) {
      node.setAttribute('width', String(Math.round(width)));
      node.setAttribute('height', String(Math.round(height)));
    }
    // The bending reaches about a third into a pill, less into a wide bar.
    image.setAttribute('href', lensMap(width, height, radius, Math.min(height * 0.45, 24)));
  };
  update();
  el.style.setProperty('--lens', `url(#${id})`);
  // Sizes change in steps (resizing, sliding indicators): rebuild once they settle.
  const observer = new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(update, 120);
  });
  observer.observe(el);
  return () => {
    clearTimeout(timer);
    observer.disconnect();
    filter.remove();
    el.style.removeProperty('--lens');
  };
}

/** A ref that gives its element a lens while `on`, for as long as it is mounted. */
export function useLens<T extends HTMLElement>(on: boolean, depth = 10): (el: T | null) => void {
  const detach = useRef<() => void>(undefined);
  return useCallback(
    (el: T | null) => {
      detach.current?.();
      detach.current = el && on ? attachLens(el, depth) : undefined;
    },
    [on, depth],
  );
}
