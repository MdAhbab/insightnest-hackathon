import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";

type T = { id: number; text: string; kind: "ok" | "info" | "err" };
const Ctx = createContext<(text: string, kind?: T["kind"]) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<T[]>([]);
  const push = useCallback((text: string, kind: T["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, text, kind }]);
    window.setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 3400);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 left-4 z-[90] flex flex-col items-end gap-2 sm:right-6 sm:bottom-6 sm:left-auto sm:max-w-[24rem]"
      >
        {list.map((t) => (
          <ToastItem key={t.id} t={t} />
        ))}
      </div>
    </Ctx.Provider>
  );
}

function ToastItem({ t }: { t: T }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const accent =
    t.kind === "err" ? "var(--oxblood)" : t.kind === "info" ? "var(--oxford)" : "var(--moss)";
  const Icon = t.kind === "err" ? AlertCircle : t.kind === "info" ? Info : CheckCircle2;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-auto flex w-full items-center gap-3 rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper-elevated)] px-4 py-3 sm:w-auto sm:min-w-[270px]"
      style={{
        boxShadow: "var(--bezel-inner-highlight), var(--nav-shadow)",
        transform: shown ? "translateY(0) scale(1)" : "translateY(10px) scale(0.98)",
        opacity: shown ? 1 : 0,
        transition: "all 0.32s var(--ease-fluid)",
      }}
    >
      <Icon
        className="h-4 w-4 shrink-0"
        style={{ color: accent }}
        strokeWidth={1.85}
        aria-hidden="true"
      />
      <span className="text-sm font-medium leading-snug text-[var(--ink)]">{t.text}</span>
    </div>
  );
}

export const useToast = () => useContext(Ctx);
