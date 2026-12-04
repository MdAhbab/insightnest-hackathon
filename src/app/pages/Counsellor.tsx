import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  CheckCircle2,
  GraduationCap,
  RotateCcw,
  Send,
} from "lucide-react";
import { ApiError } from "../api/client";
import {
  agentCounsellor,
  type AgentCitation,
  type ConversationHistoryItem,
  learnerProfileGet,
  type LearnerProfileDto,
  type SavedItemType,
} from "../api/endpoints";
import { fmtDate } from "../api/format";
import { AcademicToolNav } from "../components/AcademicInsights";
import { ScholarlyMarkdown } from "../components/AcademicPrimitives";
import { BezelCard, PillButton } from "../components/DesignPrimitives";
import { useSavedItems } from "../hooks/useSavedItems";
import { useSession } from "../providers/SessionProvider";
import { useToast } from "../components/Toast";

type Msg =
  | { from: "you"; text: string }
  | {
      from: "nest";
      text: string;
      cites?: AgentCitation[];
      streaming?: boolean;
      error?: boolean;
      retryPrompt?: string;
    };

const FLUID_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

const WELCOME: Msg = {
  from: "nest",
  text: "Welcome. Share your field of interest, degree target (BSc, MSc, or PhD), or region, and I will match you with cited programmes and scholarships from the live catalogue.",
  cites: [],
};

const STARTER_PROMPTS = [
  "Master's programmes in AI or climate ML",
  "Funded PhD scholarships in UK or Europe",
  "Scholarships supporting CSE or public health",
];

function sanitizeText(raw?: string | null): string {
  return (raw ?? "").replace(/[\u2013\u2014]/g, "-").trim();
}

function citationSaveType(rawType?: string | null): SavedItemType {
  return (rawType ?? "").toUpperCase() === "PROGRAM" ? "PROGRAM" : "SCHOLARSHIP";
}

function citationRoute(c: AgentCitation): string {
  return (c.type ?? "").toUpperCase() === "PROGRAM"
    ? `#/programs/${c.id}`
    : `#/scholarships/${c.id}`;
}

function normalizeCitations(raw: unknown): AgentCitation[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: AgentCitation[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const cand = item as Partial<AgentCitation>;
    const numericId = Number(cand.id);
    if (!Number.isFinite(numericId) || numericId <= 0) continue;
    const normalizedType = (cand.type ?? "PROGRAM").toString().toUpperCase();
    const key = `${normalizedType}-${numericId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      type: normalizedType,
      id: numericId,
      title: sanitizeText(cand.title) || "Catalogue entry",
      subtitle: cand.subtitle ? sanitizeText(cand.subtitle) : undefined,
      deadline: cand.deadline ? sanitizeText(cand.deadline) : undefined,
    });
  }
  return out;
}

export default function Counsellor() {
  const toast = useToast();
  const { session } = useSession();
  const { items: savedItems } = useSavedItems();
  const reduceMotion = useReducedMotion();

  const [msgs, setMsgs] = useState<Msg[]>([WELCOME]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [dossier, setDossier] = useState<AgentCitation[]>([]);
  const [learner, setLearner] = useState<LearnerProfileDto | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!session.signedIn || session.role !== "Learner") {
      setLearner(null);
      return;
    }
    let active = true;
    learnerProfileGet()
      .then((res) => {
        if (active) setLearner(res ?? null);
      })
      .catch(() => {
        if (active) setLearner(null);
      });
    return () => {
      active = false;
    };
  }, [session.signedIn, session.role]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs]);

  const buildHistory = (): ConversationHistoryItem[] => {
    const result: ConversationHistoryItem[] = [];
    for (const m of msgs) {
      if (m === WELCOME) continue;
      if (m.from === "you") result.push({ role: "user", text: m.text });
      else if (!m.streaming && !m.error && m.text.trim()) {
        result.push({ role: "assistant", text: m.text });
      }
    }
    return result;
  };

  const ask = async (preset?: string) => {
    const q = (preset ?? input).trim();
    if (!q || pending) return;
    setInput("");
    setMsgs((m) => [
      ...m,
      { from: "you", text: q },
      { from: "nest", text: "", streaming: true },
    ]);
    setPending(true);

    try {
      const res = await agentCounsellor({
        message: q,
        history: buildHistory(),
      });

      const safeReply =
        sanitizeText(res?.reply) ||
        "No matching programmes or scholarships were found for that query. Try broadening your field, degree level, or region.";
      const safeCitations = normalizeCitations(res?.citations);

      if (safeCitations.length > 0) {
        setDossier((prev) => {
          const existingIds = new Set(prev.map((c) => `${c.type}-${c.id}`));
          const newCites = safeCitations.filter((c) => !existingIds.has(`${c.type}-${c.id}`));
          return [...prev, ...newCites];
        });
      }

      setMsgs((m) => {
        const copy = [...m];
        copy[copy.length - 1] = {
          from: "nest",
          text: "",
          cites: safeCitations,
          streaming: true,
        };
        return copy;
      });

      if (!reduceMotion) {
        for (let i = 1; i <= safeReply.length; i += 8) {
          await new Promise((r) => setTimeout(r, 8));
          setMsgs((m) => {
            const copy = [...m];
            copy[copy.length - 1] = {
              from: "nest",
              text: safeReply.slice(0, i),
              cites: safeCitations,
              streaming: true,
            };
            return copy;
          });
        }
      }

      setMsgs((m) => {
        const copy = [...m];
        copy[copy.length - 1] = {
          from: "nest",
          text: safeReply,
          cites: safeCitations,
          streaming: false,
        };
        return copy;
      });
    } catch (e) {
      const isAuthGate = e instanceof ApiError && e.status === 401;
      const errMessage =
        e instanceof ApiError
          ? isAuthGate
            ? sanitizeText(e.message)
            : `Could not complete that request: ${sanitizeText(e.message)}.`
          : "The catalogue could not be consulted right now. Please try again.";
      setMsgs((m) => {
        const copy = [...m];
        copy[copy.length - 1] = {
          from: "nest",
          text: errMessage,
          streaming: false,
          error: true,
          retryPrompt: isAuthGate ? undefined : q,
        };
        return copy;
      });
      toast(
        isAuthGate
          ? "Guest preview limit reached — sign in to continue with Free Scholar or Pro credits."
          : "Counsellor request failed. You can retry with one click.",
        isAuthGate ? "info" : "err"
      );
    } finally {
      setPending(false);
    }
  };

  const savedCount = Array.isArray(savedItems) ? savedItems.length : 0;

  return (
    <main className="relative z-[1] pb-20 text-[var(--ink)]">
      {/* Compact .surface-academic-aura Header + Active Profile Context Chip */}
      <section className="mx-auto max-w-[1280px] px-4 pt-24 pb-4 sm:px-8">
        <BezelCard innerClassName="surface-academic-aura px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="editorial-display text-2xl text-[var(--ink)] sm:text-3xl">
                Academic Counsellor
              </h1>
              <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                Recommendations grounded in live programmes, scholarships, and faculty labs.
              </p>
            </div>

            {session.signedIn ? (
              <a
                href={session.role === "Learner" ? "#/dashboard?tab=profile" : "#/settings"}
                className="inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-xs transition-colors hover:border-[var(--oxford)]"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--moss)]" strokeWidth={2} />
                <span className="truncate font-semibold text-[var(--ink)]">
                  {session.name || "Scholar"}
                </span>
                {learner?.cgpa && (
                  <span className="shrink-0 font-mono text-[11px] text-[var(--oxford)] tabular-nums">
                    · GPA {sanitizeText(learner.cgpa)}
                  </span>
                )}
                <span className="hidden shrink-0 font-mono text-[11px] text-[var(--ink-faint)] tabular-nums sm:inline">
                  · {savedCount} saved
                </span>
              </a>
            ) : (
              <a
                href="#/login?next=%2Fcounsellor"
                className="inline-flex items-center gap-2 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
              >
                <span>Sign in to attach GPA &amp; shortlist</span>
              </a>
            )}
          </div>
        </BezelCard>
      </section>

      <section className="mx-auto max-w-[1280px] px-4 sm:px-8">
        <AcademicToolNav />

        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: FLUID_EASE }}
          className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_330px]"
        >
          {/* Left Chat Studio Card */}
          <BezelCard innerClassName="flex min-w-0 flex-col p-4 sm:p-6">
            <div
              ref={scrollRef}
              className="ledger-scroll min-h-[160px] max-h-[38vh] space-y-5 overflow-y-auto pr-1"
            >
              {msgs.map((m, i) => (
                <div key={i}>
                  {m.from === "you" ? (
                    <div className="ml-auto max-w-[88%] break-words rounded-2xl rounded-br-sm bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper))] px-4 py-3 text-sm leading-relaxed text-[var(--ink)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_22%,var(--rule))] sm:max-w-[84%]">
                      {m.text}
                    </div>
                  ) : (
                    <div className="flex max-w-[66ch] items-start gap-3">
                      <span
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--paper-deep)] text-[var(--oxford)]"
                        aria-hidden="true"
                      >
                        <GraduationCap className="h-4 w-4" strokeWidth={1.75} />
                      </span>
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="font-mono text-[11px] font-semibold text-[var(--ink-faint)]">
                          Academic Counsellor
                        </div>
                        {m.streaming && m.text === "" && pending && (
                          <div
                            className="space-y-2 py-1 motion-safe:animate-pulse"
                            role="status"
                            aria-label="Consulting academic catalogue"
                          >
                            <div className="h-3.5 w-48 max-w-full rounded-full bg-[var(--paper-deep)]" />
                            <div className="h-3.5 w-32 max-w-full rounded-full bg-[var(--paper-deep)]" />
                          </div>
                        )}
                        {m.text !== "" &&
                          (m.streaming ? (
                            <p className="whitespace-pre-line break-words text-sm leading-relaxed text-[var(--ink)]">
                              {m.text}
                            </p>
                          ) : m.error ? (
                            <div
                              role="alert"
                              className="space-y-2.5 rounded-2xl border border-[color-mix(in_srgb,var(--oxblood)_34%,var(--rule))] bg-[color-mix(in_srgb,var(--oxblood)_8%,var(--paper))] p-3.5 text-sm text-[var(--ink)]"
                            >
                              <p className="leading-relaxed text-[var(--ink-soft)]">{m.text}</p>
                              {m.retryPrompt && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={pending}
                                    onClick={() => void ask(m.retryPrompt)}
                                    className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3 text-xs font-semibold text-[var(--oxford)] transition-colors hover:border-[var(--oxford)] disabled:opacity-60"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                                    <span>Retry query</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={pending}
                                    onClick={() => setInput(m.retryPrompt ?? "")}
                                    className="inline-flex min-h-8 items-center rounded-full px-2.5 text-xs font-medium text-[var(--ink-soft)] hover:text-[var(--ink)]"
                                  >
                                    Edit question
                                  </button>
                                </div>
                              )}
                            </div>
                          ) : (
                            <ScholarlyMarkdown
                              content={m.text}
                              onCitationClick={(citeIdx) => {
                                const target = m.cites?.[citeIdx - 1];
                                if (target) {
                                  window.location.hash = citationRoute(target);
                                }
                              }}
                            />
                          ))}
                        {m.cites && m.cites.length > 0 && !m.streaming && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {m.cites.map((c, idx) => (
                              <a
                                key={`${c.type}-${c.id}`}
                                href={citationRoute(c)}
                                className="inline-flex max-w-full items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_10%,transparent)] px-3 py-1 text-xs font-semibold text-[var(--oxford)] transition-colors hover:border-[var(--oxford)] hover:bg-[color-mix(in_srgb,var(--oxford)_18%,var(--paper-raised))]"
                              >
                                <span className="shrink-0 font-mono tabular-nums">[{idx + 1}]</span>
                                <span className="max-w-[190px] truncate sm:max-w-[220px]">
                                  {c.title}
                                </span>
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Starter Prompts + Sticky Composer Footer */}
            <div className="sticky bottom-0 mt-4 border-t border-[var(--rule)] bg-[var(--paper-raised)] pt-3.5">
              {msgs.length === 1 && !pending && (
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-medium text-[var(--ink-faint)]">
                    Ask:
                  </span>
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void ask(prompt)}
                      className="rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-3 py-1 text-left text-xs font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void ask();
                }}
                className="flex items-center gap-2 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] p-1.5 pl-3.5 transition-[border-color,box-shadow] focus-within:border-[var(--oxford)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--oxford)_20%,transparent)] sm:pl-4"
              >
                <input
                  aria-label="Ask the academic counsellor"
                  placeholder={
                    pending
                      ? "Consulting live catalogue..."
                      : "Ask about programmes, labs, or scholarships..."
                  }
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={pending}
                  className="min-h-9 min-w-0 flex-1 bg-transparent text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none disabled:opacity-60 sm:text-sm"
                />
                <PillButton
                  type="submit"
                  disabled={pending || !input.trim()}
                  variant="accent"
                  withIcon={false}
                  className="shrink-0 !px-3.5 !py-2 !text-xs sm:!px-4"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Send className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{pending ? "Thinking..." : "Send"}</span>
                  </span>
                </PillButton>
              </form>
            </div>
          </BezelCard>

          {/* Right Sticky Citations Dossier */}
          <aside id="dossier" className="min-w-0 sticky-rail">
            <BezelCard innerClassName="p-4 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="serif text-lg font-medium text-[var(--ink)]">Cited entries</h2>
                <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--ink-soft)] tabular-nums">
                  {dossier.length}
                </span>
              </div>

              {dossier.length === 0 ? (
                <p className="mt-3 text-xs leading-relaxed text-[var(--ink-soft)] sm:text-sm">
                  Programmes and scholarships referenced during your consultation appear here for 1-click bookmarking.
                </p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {dossier.map((c, i) => (
                    <DossierEntry key={`${c.type}-${c.id}`} cite={c} index={i + 1} />
                  ))}
                </ul>
              )}
            </BezelCard>
          </aside>
        </motion.div>
      </section>
    </main>
  );
}

function DossierEntry({ cite, index }: { cite: AgentCitation; index: number }) {
  const { isSaved, toggle } = useSavedItems();
  const saveType = citationSaveType(cite.type);
  const saved = isSaved(saveType, cite.id);
  const href = citationRoute(cite);

  return (
    <li className="rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] px-1.5 font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
          {index}
        </span>
        <div className="min-w-0 flex-1">
          <a
            href={href}
            className="inline-flex items-start gap-1 break-words text-sm font-semibold leading-snug text-[var(--ink)] transition-colors hover:text-[var(--oxford)]"
          >
            <span>{cite.title}</span>
            <ArrowUpRight
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </a>
          {(cite.subtitle || cite.deadline) && (
            <div className="mt-1 text-xs text-[var(--ink-soft)]">
              {[
                cite.subtitle ? sanitizeText(cite.subtitle) : null,
                cite.deadline ? `Due ${sanitizeText(fmtDate(cite.deadline))}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]">
          {saveType === "PROGRAM" ? "Programme" : "Scholarship"}
        </span>
        <button
          type="button"
          aria-pressed={saved}
          onClick={() =>
            void toggle(saveType, cite.id, {
              title: cite.title,
              subtitle: cite.subtitle,
              deadline: cite.deadline,
              route: href,
            })
          }
          className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
            saved
              ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] text-[var(--oxford)]"
              : "border-[var(--rule-strong)] bg-[var(--paper-raised)] text-[var(--ink)] hover:border-[var(--oxford)]"
          }`}
        >
          {saved ? (
            <Check className="h-3.5 w-3.5 text-[var(--moss)]" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Bookmark
              className="h-3.5 w-3.5 text-[var(--oxford)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          )}
          <span>{saved ? "Saved" : "Save"}</span>
        </button>
      </div>
    </li>
  );
}
