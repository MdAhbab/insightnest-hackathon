import { useEffect, useId, type ReactNode } from "react";
import { X } from "lucide-react";

/**
 * Responsive scholarly overlay drawer:
 * - `< 640px` (mobile): 92dvh rounded-t-[26px] bottom-sheet with safe-area padding
 * - `sm+` (tablet/desktop): floating right double-bezel sheet over `var(--scrim)` backdrop
 */
export function ActionDrawer({
  open,
  onClose,
  title,
  kicker,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  kicker?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-end backdrop-blur-sm sm:items-stretch sm:p-3"
      style={{ background: "var(--scrim)" }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[26px] border border-[var(--rule-strong)] bg-[var(--paper-raised)] sm:h-full sm:max-h-[calc(100dvh-1.5rem)] sm:max-w-lg sm:rounded-[24px] md:max-w-xl"
        style={{
          boxShadow: "var(--bezel-inner-highlight), var(--nav-shadow)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile bottom-sheet grab handle */}
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--rule-strong)]" />
        </div>

        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--rule)] bg-[var(--paper-raised)] px-5 pt-4 pb-4 sm:px-7 sm:pt-6">
          <div className="min-w-0">
            {kicker && (
              <div className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--oxford)]">
                {kicker}
              </div>
            )}
            <h2
              id={titleId}
              className="serif mt-1 truncate text-xl font-medium tracking-tight text-[var(--ink)] sm:text-2xl"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] text-[var(--ink-soft)] transition-colors hover:border-[var(--rule-strong)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </header>

        <div
          className="ledger-scroll min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-7"
          style={
            !footer
              ? { paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }
              : undefined
          }
        >
          {children}
        </div>

        {footer && (
          <footer
            className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-[var(--rule)] bg-[var(--paper-raised)] px-5 pt-4 sm:px-7"
            style={{
              paddingBottom: "max(1rem, env(safe-area-inset-bottom))",
            }}
          >
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}

export function Confirm({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel = "Confirm",
  danger = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 backdrop-blur-sm sm:p-6"
      style={{ background: "var(--scrim)" }}
      onClick={onClose}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md rounded-[24px] border border-[var(--rule-strong)] bg-[var(--paper-elevated)] p-6 sm:p-7"
        style={{
          boxShadow: "var(--bezel-inner-highlight), var(--nav-shadow)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="font-mono text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: danger ? "var(--oxblood)" : "var(--oxford)" }}
        >
          {danger ? "Confirmation required" : "Confirm action"}
        </div>
        <h3
          id={titleId}
          className="serif mt-2 text-xl font-medium tracking-tight text-[var(--ink)]"
        >
          {title}
        </h3>
        <div className="mt-3 text-sm leading-relaxed text-[var(--ink-soft)]">{body}</div>
        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <button type="button" onClick={onClose} className="btn-ink btn-ghost">
            <span>Cancel</span>
          </button>
          {danger ? (
            <button
              type="button"
              onClick={() => {
                onConfirm();
                onClose();
              }}
              className="inline-flex items-center justify-center rounded-full bg-[var(--oxblood)] px-5 py-2.5 text-sm font-semibold text-white transition-all hover:opacity-92 active:scale-[0.98]"
            >
              {confirmLabel}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onConfirm();
                onClose();
              }}
              className="btn-ink btn-gold"
            >
              <span>{confirmLabel}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Accessible rounded-xl form field used across drawers and portals (16px on mobile to prevent iOS Safari focus zoom). */
export function DField({
  label,
  value,
  onChange,
  type = "text",
  textarea = false,
  options,
  placeholder,
  disabled = false,
  required = false,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  textarea?: boolean;
  options?: string[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  hint?: string;
}) {
  const fieldId = useId();
  const baseControlClass =
    "w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] sm:text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] transition-shadow focus:outline-none focus:ring-2 focus:ring-[var(--oxford)] disabled:opacity-60";

  return (
    <div className="space-y-1.5">
      <label htmlFor={fieldId} className="block text-[13px] font-medium text-[var(--ink-soft)]">
        {label}
        {required && <span className="ml-0.5 text-[var(--oxblood)]">*</span>}
      </label>
      {options ? (
        <select
          id={fieldId}
          value={value}
          disabled={disabled}
          required={required}
          onChange={(e) => onChange(e.target.value)}
          className={baseControlClass}
        >
          <option value="">Select an option</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : textarea ? (
        <textarea
          id={fieldId}
          rows={5}
          value={value}
          disabled={disabled}
          required={required}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`${baseControlClass} resize-y leading-relaxed`}
        />
      ) : (
        <input
          id={fieldId}
          type={type}
          value={value}
          disabled={disabled}
          required={required}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={baseControlClass}
        />
      )}
      {hint && <p className="text-xs text-[var(--ink-faint)]">{hint}</p>}
    </div>
  );
}

export function DGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">{children}</div>;
}

export function DSection({
  title,
  index,
  children,
}: {
  title: string;
  index: string;
  children: ReactNode;
}) {
  return (
    <section className="mb-6 space-y-4 border-b border-[var(--rule)] pb-6 last:mb-0 last:border-b-0 last:pb-0">
      <div className="flex items-baseline gap-2.5">
        <span className="section-index">{index}</span>
        <h3 className="serif text-lg font-medium tracking-tight text-[var(--ink)]">{title}</h3>
      </div>
      {children}
    </section>
  );
}
