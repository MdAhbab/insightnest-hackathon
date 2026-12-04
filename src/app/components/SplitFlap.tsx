/**
 * Precision tabular academic KPI counter.
 * Renders crisp lining numerals (`IBM Plex Mono` `tabular-nums`) with zero vertical
 * digit-strip overflow so counters never clip across zoom levels or device pixel ratios.
 */
export function SplitFlap({
  value,
  pad = 0,
  className = "",
}: {
  value: number;
  pad?: number;
  className?: string;
}) {
  const safeTarget = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  const formatted = pad > 0 ? String(safeTarget).padStart(pad, "0") : String(safeTarget);

  return (
    <span
      className={`inline-block font-mono tabular-nums leading-tight ${className}`}
      aria-label={String(safeTarget)}
    >
      {formatted}
    </span>
  );
}
