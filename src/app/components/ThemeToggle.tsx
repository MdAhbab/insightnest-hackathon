import { Moon, Sun } from "lucide-react";
import { useTheme } from "../providers/ThemeProvider";

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={dark}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="group relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] text-[var(--ink-soft)] transition-all duration-300 ease-[var(--ease-fluid)] hover:border-[var(--rule-strong)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)] active:scale-95 motion-reduce:transition-none"
    >
      <span
        className="inline-flex items-center justify-center transition-transform duration-500 ease-[var(--ease-fluid)] group-hover:scale-105 motion-reduce:transition-none"
        style={{ transform: dark ? "rotate(-12deg)" : "rotate(0deg)" }}
        aria-hidden="true"
      >
        {dark ? (
          <Moon className="h-4 w-4" strokeWidth={1.65} />
        ) : (
          <Sun className="h-4 w-4" strokeWidth={1.65} />
        )}
      </span>
    </button>
  );
}
