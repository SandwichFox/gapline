// A circuit's shape (north up, in a 100 × 100 box) as a line, for the tiles and cards that show
// which weekend they are about.

export function CircuitOutline({ points, className }: { points: [number, number][]; className?: string }) {
  return (
    <svg viewBox="-4 -4 108 108" className={className} aria-hidden data-testid="circuit-outline">
      <polygon
        points={points.map(([x, y]) => `${x},${y}`).join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth={4}
        strokeLinejoin="round"
      />
    </svg>
  );
}
