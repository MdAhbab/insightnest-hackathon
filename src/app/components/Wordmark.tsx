export function Wordmark({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <a href="#/" className={"inline-flex items-baseline gap-1.5 select-none " + className} aria-label="InsightNest Home">
      <span
        className="font-bold tracking-tight text-[var(--ink)]"
        style={{ fontSize: size, lineHeight: 1 }}
      >
        Insight<span className="text-[var(--oxford)]">Nest</span>
      </span>
    </a>
  );
}
