import type { ReactNode } from "react";
import { Bookmark, ChevronRight } from "lucide-react";

/**
 * Clean list card row for catalogues and directories.
 * Navigates to `href` (or calls `onClick`). The bookmark renders only when `onToggleSave` is wired.
 */
export function LedgerRow({
  index: _index,
  title,
  subtitle,
  meta,
  badges,
  href,
  onClick,
  saved = false,
  onToggleSave,
}: {
  index?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  meta?: ReactNode;
  badges?: ReactNode;
  href?: string;
  onClick?: () => void;
  saved?: boolean;
  onToggleSave?: () => void;
}) {
  const interactive = Boolean(href || onClick);
  const interact = () => {
    if (href) window.location.hash = href;
    else onClick?.();
  };

  return (
    <div
      className={`ledger-row group grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 px-4 py-4 sm:px-5 sm:py-5 md:grid-cols-[minmax(0,1fr)_auto_auto] md:gap-x-6 ${
        interactive ? "cursor-pointer" : "cursor-default"
      }`}
      onClick={interactive ? interact : undefined}
      role={interactive ? "link" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                interact();
              }
            }
          : undefined
      }
    >
      <div className="min-w-0">
        <div className="row-title text-[16px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)] transition-colors duration-300 ease-[var(--ease-fluid)] group-hover:text-[var(--oxford)] sm:text-[17px]">
          {title}
        </div>
        {subtitle && (
          <div className="row-meta mt-1 text-[13.5px] leading-relaxed text-[var(--ink-soft)]">
            {subtitle}
          </div>
        )}
        {(badges || meta) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 md:hidden">
            {badges}
            {meta && (
              <span className="text-xs font-medium text-[var(--ink-faint)] tabular">
                {meta}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="row-meta hidden text-right text-[13px] font-medium text-[var(--ink-faint)] tabular md:block">
        {meta}
      </div>

      <div className="flex items-center justify-end gap-2.5">
        {badges && (
          <div className="hidden flex-wrap items-center justify-end gap-1.5 md:flex">
            {badges}
          </div>
        )}
        {onToggleSave && (
          <button
            type="button"
            aria-label={saved ? "Remove from saved" : "Save item"}
            aria-pressed={saved}
            data-saved={saved}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave();
            }}
            onKeyDown={(e) => e.stopPropagation()}
            className="row-save inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-transparent transition-all duration-200 ease-[var(--ease-fluid)] hover:border-[var(--rule)] hover:bg-[var(--paper-deep)] active:scale-95 motion-reduce:transition-none"
          >
            <Bookmark
              className="h-4 w-4"
              strokeWidth={1.65}
              fill={saved ? "currentColor" : "none"}
              aria-hidden="true"
            />
          </button>
        )}
        {interactive && (
          <ChevronRight
            className="row-chevron h-4 w-4 shrink-0"
            strokeWidth={1.65}
            aria-hidden="true"
          />
        )}
      </div>
    </div>
  );
}

/** Pill badge used inside LedgerRow items. */
export function RowBadge({ children }: { children: ReactNode }) {
  return (
    <span className="row-badge inline-flex items-center whitespace-nowrap rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2.5 py-1 text-xs font-medium text-[var(--ink-soft)]">
      {children}
    </span>
  );
}
