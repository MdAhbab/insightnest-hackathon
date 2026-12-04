import type { ReactNode } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";

/**
 * Machined Double-Bezel card container (outer translucent shell + inner elevated core).
 */
export function BezelCard({
  children,
  className = "",
  innerClassName = "p-6 sm:p-7",
  interactive = false,
}: {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  interactive?: boolean;
}) {
  return (
    <div className={`bezel-outer ${interactive ? "bezel-interactive" : ""} ${className}`}>
      <div className={`bezel-inner h-full ${innerClassName}`}>{children}</div>
    </div>
  );
}

/**
 * Rounded-full pill CTA with nested trailing icon circle ("Button-in-Button" pattern).
 */
export function PillLink({
  href,
  children,
  variant = "primary",
  external = false,
  className = "",
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "accent" | "ghost";
  external?: boolean;
  className?: string;
}) {
  const isGhost = variant === "ghost";
  const variantClass =
    variant === "accent"
      ? "btn-pill-accent"
      : variant === "ghost"
      ? "btn-pill-ghost"
      : "btn-pill-primary";

  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className={`group btn-pill ${variantClass} ${className}`}
    >
      <span>{children}</span>
      {!isGhost && (
        <span className="btn-icon-well" aria-hidden="true">
          {external ? <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} /> : <ArrowRight className="h-4 w-4" strokeWidth={1.75} />}
        </span>
      )}
    </a>
  );
}

export function PillButton({
  children,
  onClick,
  type = "button",
  disabled = false,
  variant = "primary",
  withIcon = true,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  variant?: "primary" | "accent" | "ghost";
  withIcon?: boolean;
  className?: string;
}) {
  const isGhost = variant === "ghost";
  const variantClass =
    variant === "accent"
      ? "btn-pill-accent"
      : variant === "ghost"
      ? "btn-pill-ghost"
      : "btn-pill-primary";

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`group btn-pill ${variantClass} ${!withIcon && !isGhost ? "btn-pill-plain" : ""} ${
        disabled ? "opacity-50 pointer-events-none" : ""
      } ${className}`}
    >
      <span>{children}</span>
      {withIcon && !isGhost && (
        <span className="btn-icon-well" aria-hidden="true">
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
        </span>
      )}
    </button>
  );
}

export function CleanEmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="bezel-outer">
      <div className="bezel-inner px-6 py-12 text-center">
        <h3 className="text-lg font-semibold text-[var(--ink)]">{title}</h3>
        <p className="mx-auto mt-2 max-w-[46ch] text-sm text-[var(--ink-soft)]">{description}</p>
        {action && <div className="mt-6 flex justify-center">{action}</div>}
      </div>
    </div>
  );
}
