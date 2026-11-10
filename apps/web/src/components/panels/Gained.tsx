/** Positions gained (▲) or lost (▼), e.g. against the grid. */
export function Gained({ n }: { n?: number }) {
  if (!n) return <span className="text-ink-3">–</span>;
  return n > 0 ? (
    <span className="text-t-green">▲{n}</span>
  ) : (
    <span className="text-s-critical">▼{Math.abs(n)}</span>
  );
}
