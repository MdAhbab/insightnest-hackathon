import { useEffect, useId, useState } from "react";
import { ArrowUpRight, CheckCircle2, FileCheck2, FileText, Trash2, Upload, X } from "lucide-react";
import { ApiError } from "../api/client";
import {
  aiCritiqueApplication,
  type ApplicationCriticResponse,
} from "../api/aiWorkflowsApi";
import { useSession } from "../providers/SessionProvider";
import { useSubscription } from "../providers/SubscriptionProvider";
import { useToast } from "./Toast";
import {
  learnerProfileGet,
  resourceDownloadUrl,
  resourcesUpload,
  usersSettingsGet,
} from "../api/endpoints";

export type ApplyFlowField = {
  key: string;
  label: string;
  type?: "short" | "long" | "select" | "file";
  options?: string[];
  placeholder?: string;
  required?: boolean;
};

export type ApplyFlowStep = {
  title: string;
  fields: ApplyFlowField[];
};

const DRAFT_PREFIX = "insightnest.applyDraft.";

interface StoredApplyDraft {
  stepIndex: number;
  values: Record<string, string>;
  savedAt: string;
}

export function hasSavedApplyDraft(refCode: string): boolean {
  if (!refCode || typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(`${DRAFT_PREFIX}${refCode}`);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StoredApplyDraft>;
    return Boolean(parsed && parsed.values && Object.keys(parsed.values).length > 0);
  } catch {
    return false;
  }
}

export function clearSavedApplyDraft(refCode: string): void {
  if (!refCode || typeof window === "undefined") return;
  try {
    localStorage.removeItem(`${DRAFT_PREFIX}${refCode}`);
  } catch {}
}

function loadSavedDraft(refCode: string, maxSteps: number): StoredApplyDraft | null {
  try {
    const raw = localStorage.getItem(`${DRAFT_PREFIX}${refCode}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredApplyDraft>;
    if (!parsed || typeof parsed !== "object" || !parsed.values) return null;
    const stepIndex =
      typeof parsed.stepIndex === "number"
        ? Math.max(0, Math.min(maxSteps - 1, parsed.stepIndex))
        : 0;
    return {
      stepIndex,
      values: parsed.values,
      savedAt: parsed.savedAt ?? "",
    };
  } catch {
    return null;
  }
}

export function ApplyFlow({
  steps,
  onClose,
  title,
  refCode,
  targetType,
  targetId,
  onSubmit,
  submitError,
}: {
  steps: ApplyFlowStep[];
  onClose: () => void;
  title: string;
  refCode: string;
  targetType?: "PROGRAM" | "SCHOLARSHIP";
  targetId?: number;
  /** Called on final step submit. Receives all field values + optional `supportingDocumentPath`. Should throw on failure. */
  onSubmit?: (answers: Record<string, string>) => Promise<void>;
  /** Error message to display inside modal on submission failure. */
  submitError?: string;
}) {
  const { session } = useSession();
  const { refreshSubscription } = useSubscription();
  const toast = useToast();
  const titleId = useId();

  const initialDraft = loadSavedDraft(refCode, steps.length);
  const [i, setI] = useState<number>(() => initialDraft?.stepIndex ?? 0);
  const [v, setV] = useState<Record<string, string>>(() => initialDraft?.values ?? {});
  const [draftRestored, setDraftRestored] = useState<boolean>(() => Boolean(initialDraft));
  const [autoPrefilled, setAutoPrefilled] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const [localError, setLocalError] = useState("");

  // Embedded Agent 2: SOP & Programme Fit Critic state
  const [critiquePending, setCritiquePending] = useState(false);
  const [critiqueError, setCritiqueError] = useState("");
  const [critiqueNeedPro, setCritiqueNeedPro] = useState(false);
  const [critiqueResult, setCritiqueResult] = useState<ApplicationCriticResponse | null>(null);

  const resolvedTargetType: "PROGRAM" | "SCHOLARSHIP" =
    targetType ?? (refCode.toUpperCase().startsWith("SC-") ? "SCHOLARSHIP" : "PROGRAM");
  const resolvedTargetId: number =
    targetId ?? (Number(refCode.replace(/[^0-9]/g, "")) || 1);

  // Body scroll lock & Escape handler
  useEffect(() => {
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
  }, [onClose]);

  // Auto-prefill from signed-in session + scholarly settings / learner dossier
  useEffect(() => {
    if (!session.signedIn) return;
    let cancelled = false;

    (async () => {
      let autoFill = true;
      let statementTemplate = "";
      let learner: {
        educationHistory?: string;
        cgpa?: string;
        nationality?: string;
      } | null = null;

      try {
        const settings = await usersSettingsGet();
        autoFill = settings.preferences?.autoFillApplications !== false;
        statementTemplate = settings.preferences?.defaultStatementTemplate ?? "";
        learner = settings.learnerProfile ?? null;
      } catch {
        try {
          learner = await learnerProfileGet();
        } catch {}
      }

      if (cancelled || !autoFill) return;

      const eduLine = learner?.educationHistory?.split(/\r?\n|;/)[0]?.trim() ?? "";

      setV((prev) => {
        const next = { ...prev };
        let changed = false;
        const fill = (key: string, candidate?: string | null) => {
          if (!candidate || !candidate.trim()) return;
          if (!next[key] || !next[key].trim()) {
            next[key] = candidate.trim();
            changed = true;
          }
        };

        fill("name", session.name);
        fill("email", session.email);
        fill("nat", learner?.nationality);
        fill("gpa", learner?.cgpa);
        if (eduLine) {
          fill("degree", eduLine);
          fill("deg", eduLine);
        }
        if (statementTemplate) {
          fill("statement", statementTemplate);
          fill("stmt", statementTemplate);
        }

        if (changed) setAutoPrefilled(true);
        return changed ? next : prev;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [session.signedIn, session.name, session.email]);

  const handleSaveDraftAndClose = () => {
    try {
      const payload: StoredApplyDraft = {
        stepIndex: i,
        values: v,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(`${DRAFT_PREFIX}${refCode}`, JSON.stringify(payload));
      toast(`Draft saved (${refCode})`, "info");
    } catch {}
    onClose();
  };

  const handleResetDraft = () => {
    clearSavedApplyDraft(refCode);
    setDraftRestored(false);
    setV({});
    setI(0);
    setLocalError("");
    toast("Cleared saved draft", "info");
  };

  const handleFileUpload = async (fieldKey: string, fieldLabel: string, file: File | null) => {
    if (!file) return;
    setLocalError("");
    setUploadingKey(fieldKey);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", `${refCode} - ${fieldLabel} (${file.name})`);
      fd.append("publicAccess", "false");
      fd.append("resourceType", "PDF");
      const uploaded = await resourcesUpload(fd);
      const docUrl = resourceDownloadUrl(uploaded.id);
      setV((prev) => ({
        ...prev,
        [fieldKey]: docUrl,
        [`${fieldKey}_name`]: file.name,
        supportingDocumentPath: docUrl,
      }));
      toast(`Uploaded ${file.name}`, "ok");
    } catch {
      // Graceful fallback if upload endpoint is restricted for role or offline
      setV((prev) => ({
        ...prev,
        [fieldKey]: file.name,
        [`${fieldKey}_name`]: file.name,
        supportingDocumentPath: prev.supportingDocumentPath || file.name,
      }));
      toast(`Attached ${file.name} locally (you can also paste a document URL)`, "info");
    } finally {
      setUploadingKey(null);
    }
  };

  const validateCurrentStep = (isFinalSubmit: boolean): boolean => {
    const currentStep = steps[i];
    if (!currentStep) return true;

    for (const f of currentStep.fields) {
      if (f.required && !(v[f.key] ?? "").trim()) {
        setLocalError(`Please complete "${f.label}" before continuing.`);
        return false;
      }
      if (f.key === "agree") {
        const val = (v.agree ?? "").trim();
        if (val !== "Yes") {
          setLocalError("Please confirm the accuracy declaration ('Yes') before submitting.");
          return false;
        }
      }
    }

    if (isFinalSubmit) {
      const hasAgreeAnywhere = steps.some((st) => st.fields.some((f) => f.key === "agree"));
      if (hasAgreeAnywhere && (v.agree ?? "").trim() !== "Yes") {
        setLocalError("Please confirm the accuracy declaration ('Yes') before submitting.");
        return false;
      }
    }

    setLocalError("");
    return true;
  };

  const handleNextStep = () => {
    if (!validateCurrentStep(false)) return;
    setI((prev) => Math.min(steps.length - 1, prev + 1));
  };

  const handleRunCritique = async (statementKey: string) => {
    const statementText = (v[statementKey] ?? "").trim();
    if (!statementText) {
      setCritiqueNeedPro(false);
      setCritiqueError("Write a draft statement above before running the programme fit audit.");
      return;
    }
    if (!session.signedIn) {
      setCritiqueNeedPro(false);
      setCritiqueError("Sign in to audit your statement against institutional requirements.");
      return;
    }
    setCritiquePending(true);
    setCritiqueError("");
    setCritiqueNeedPro(false);
    try {
      const highlightsText = [
        v.degree || v.deg,
        v.inst,
        v.gpa ? `GPA ${v.gpa}` : "",
        v.title,
        v.sup,
        v.abstract,
        v.proj,
      ]
        .filter(Boolean)
        .join(" · ");

      const res = await aiCritiqueApplication({
        targetType: resolvedTargetType,
        targetId: resolvedTargetId,
        statementText,
        highlightsText: highlightsText || undefined,
      });
      setCritiqueResult(res);
      void refreshSubscription();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 402 || e.status === 403) {
          setCritiqueNeedPro(true);
        }
        setCritiqueError(e.message.replace(/\u2014/g, " - "));
      } else {
        setCritiqueError("Could not run statement audit right now.");
      }
    } finally {
      setCritiquePending(false);
    }
  };

  const handleInsertPolishedOpening = (statementKey: string) => {
    const excerpt = critiqueResult?.polishedOpeningExcerpt?.replace(/\u2014/g, " - ").trim();
    if (!excerpt) return;
    setV((prev) => {
      const existing = (prev[statementKey] ?? "").trim();
      const combined = existing ? `${excerpt}\n\n${existing}` : excerpt;
      return { ...prev, [statementKey]: combined };
    });
    toast("Inserted polished opening paragraph above your draft", "ok");
  };

  const handleSubmit = async () => {
    if (!validateCurrentStep(true)) return;
    if (onSubmit) {
      setPending(true);
      setLocalError("");
      try {
        await onSubmit(v);
        clearSavedApplyDraft(refCode);
        setDone(true);
      } catch (e) {
        setLocalError(e instanceof Error ? e.message : "Submission failed.");
      } finally {
        setPending(false);
      }
    } else {
      clearSavedApplyDraft(refCode);
      setDone(true);
    }
  };

  if (done) {
    return (
      <Shell titleId={titleId} onClose={onClose}>
        <div className="px-6 py-12 text-center sm:px-10">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--moss)_14%,transparent)] text-[var(--moss)]">
            <CheckCircle2 className="h-6 w-6" strokeWidth={1.8} />
          </span>
          <div className="mt-4 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--oxford)]">
            Filed · {refCode}
          </div>
          <h2
            id={titleId}
            className="serif mt-2 text-2xl font-medium tracking-tight text-[var(--ink)] sm:text-3xl"
          >
            Your application has been received
          </h2>
          <p className="mx-auto mt-3 max-w-[44ch] text-sm leading-relaxed text-[var(--ink-soft)]">
            A record has been logged in your applicant dossier. You can monitor review updates and
            reviewer notes from your dashboard.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a href="#/dashboard" className="btn-ink btn-gold">
              <span>Open dashboard</span>
            </a>
            <a href="#/messages" className="btn-ink btn-ghost">
              <span>View inbox</span>
            </a>
          </div>
        </div>
      </Shell>
    );
  }

  const step = steps[i];
  const errorMsg = localError || submitError;
  const controlClass =
    "w-full rounded-xl bg-[var(--paper)] px-3.5 py-2.5 text-[16px] sm:text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] transition-shadow focus:outline-none focus:ring-2 focus:ring-[var(--oxford)]";

  return (
    <Shell titleId={titleId} onClose={onClose}>
      {/* Sticky Header */}
      <header className="shrink-0 border-b border-[var(--rule)] bg-[var(--paper-raised)] px-5 pt-4 pb-4 sm:px-8 sm:pt-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--oxford)]">
                Application · {refCode}
              </span>
              {draftRestored && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-[var(--ink-soft)]">
                  Draft restored
                </span>
              )}
              {!draftRestored && autoPrefilled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--oxford)_10%,transparent)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--oxford)]">
                  <FileCheck2 className="h-3 w-3" strokeWidth={1.75} />
                  Dossier pre-filled
                </span>
              )}
            </div>
            <h2
              id={titleId}
              className="serif mt-1.5 text-xl font-medium tracking-tight text-[var(--ink)] sm:text-2xl"
            >
              {title}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <div className="text-right font-mono text-xs text-[var(--ink-faint)] tabular-nums">
              Step{" "}
              <span className="font-semibold text-[var(--ink)]">
                {String(i + 1).padStart(2, "0")}
              </span>
              /{String(steps.length).padStart(2, "0")}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close application modal"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] text-[var(--ink-soft)] transition-colors hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Step Progress Strip */}
        <div className="mt-4 flex gap-1.5" aria-hidden="true">
          {steps.map((_, k) => (
            <span
              key={k}
              className="h-1.5 flex-1 rounded-full transition-colors duration-300"
              style={{
                background: k <= i ? "var(--oxford)" : "var(--rule-strong)",
              }}
            />
          ))}
        </div>
      </header>

      {/* Scrollable Step Body */}
      <div className="ledger-scroll min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        <div className="flex items-center justify-between gap-2">
          <h3 className="serif text-lg font-medium text-[var(--ink)]">{step.title}</h3>
          {draftRestored && (
            <button
              type="button"
              onClick={handleResetDraft}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-faint)] hover:text-[var(--oxblood)] transition-colors"
            >
              <Trash2 className="h-3 w-3" strokeWidth={1.75} />
              Clear draft
            </button>
          )}
        </div>

        <div className="mt-5 space-y-5">
          {step.fields.map((f) => {
            const fieldVal = v[f.key] ?? "";
            const uploadedName = v[`${f.key}_name`];
            const isUploading = uploadingKey === f.key;

            return (
              <div key={f.key} className="space-y-1.5">
                <label className="block text-[13px] font-medium text-[var(--ink-soft)]">
                  {f.label}
                  {(f.required || f.key === "agree") && (
                    <span className="ml-0.5 text-[var(--oxblood)]">*</span>
                  )}
                </label>

                {f.type === "long" ? (
                  <textarea
                    rows={5}
                    value={fieldVal}
                    placeholder={f.placeholder}
                    onChange={(e) => {
                      setLocalError("");
                      setV({ ...v, [f.key]: e.target.value });
                    }}
                    className={`${controlClass} resize-y leading-relaxed`}
                  />
                ) : f.type === "select" ? (
                  <select
                    value={fieldVal}
                    onChange={(e) => {
                      setLocalError("");
                      setV({ ...v, [f.key]: e.target.value });
                    }}
                    className={controlClass}
                  >
                    <option value="">Select an option</option>
                    {(f.options ?? []).map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : f.type === "file" ? (
                  <div className="space-y-2.5 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]/60 p-3.5">
                    {uploadedName ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--paper-raised)] px-3.5 py-2.5 ring-1 ring-[var(--oxford)]">
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText
                            className="h-4 w-4 shrink-0 text-[var(--oxford)]"
                            strokeWidth={1.75}
                          />
                          <span className="truncate text-xs font-semibold text-[var(--ink)]">
                            {uploadedName}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const copy = { ...v };
                            delete copy[f.key];
                            delete copy[`${f.key}_name`];
                            setV(copy);
                          }}
                          className="rounded-full p-1 text-[var(--ink-faint)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
                          aria-label="Remove uploaded file"
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    ) : (
                      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-3 transition-colors hover:border-[var(--oxford)]">
                        <Upload
                          className="h-4 w-4 shrink-0 text-[var(--oxford)]"
                          strokeWidth={1.75}
                        />
                        <div className="min-w-0">
                          <span className="block text-xs font-semibold text-[var(--ink)]">
                            {isUploading ? "Uploading document..." : "Upload supporting file"}
                          </span>
                          <span className="block text-[11px] text-[var(--ink-faint)]">
                            PDF, DOCX, PPTX, TXT, or ZIP (up to 20 MB)
                          </span>
                        </div>
                        <input
                          type="file"
                          disabled={isUploading}
                          accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,.zip"
                          className="hidden"
                          onChange={(e) =>
                            handleFileUpload(f.key, f.label, e.target.files?.[0] ?? null)
                          }
                        />
                      </label>
                    )}

                    <input
                      type="url"
                      value={uploadedName ? "" : fieldVal}
                      placeholder="Or paste document URL (Google Drive, institutional PDF, arXiv)..."
                      onChange={(e) => {
                        const urlVal = e.target.value;
                        setV((prev) => ({
                          ...prev,
                          [f.key]: urlVal,
                          ...(urlVal.trim() ? { supportingDocumentPath: urlVal.trim() } : {}),
                        }));
                      }}
                      className={controlClass}
                    />
                  </div>
                ) : (
                  <input
                    type="text"
                    value={fieldVal}
                    placeholder={f.placeholder}
                    onChange={(e) => {
                      setLocalError("");
                      setV({ ...v, [f.key]: e.target.value });
                    }}
                    className={controlClass}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Embedded Agent 2: SOP & Programme Fit Critic */}
        {(() => {
          const statementField = step.fields.find(
            (f) => f.key === "statement" || f.key === "stmt"
          );
          if (!statementField) return null;

          return (
            <div className="mt-6 rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper-deep)]/60 p-4 sm:p-5 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--oxford)]">
                    SOP &amp; Programme Fit Critic
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                    Evaluate specificity, institutional alignment, empirical evidence, and matching laboratories before submitting.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={critiquePending}
                  onClick={() => void handleRunCritique(statementField.key)}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[var(--oxford)] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <FileCheck2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {critiquePending
                      ? "Auditing statement..."
                      : "Audit Statement Against Programme"}
                  </span>
                </button>
              </div>

              {critiqueError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[color-mix(in_srgb,var(--oxblood)_35%,var(--rule))] bg-[color-mix(in_srgb,var(--oxblood)_8%,var(--paper))] px-3.5 py-2.5 text-xs text-[var(--oxblood)] flex flex-wrap items-center justify-between gap-2"
                >
                  <span>{critiqueError}</span>
                  {critiqueNeedPro && (
                    <a
                      href="#/pricing"
                      onClick={onClose}
                      className="font-semibold text-[var(--oxford)] underline underline-offset-2"
                    >
                      Upgrade to Researcher Pro -&gt;
                    </a>
                  )}
                </div>
              )}

              {critiqueResult && (
                <div className="space-y-4 border-t border-[var(--rule)] pt-4">
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {[
                      { label: "Overall Fit", val: critiqueResult.overallScore },
                      { label: "Specificity", val: critiqueResult.specificityScore },
                      { label: "Alignment", val: critiqueResult.alignmentScore },
                      { label: "Evidence", val: critiqueResult.evidenceScore },
                    ].map((metric) => (
                      <div
                        key={metric.label}
                        className="rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] p-3"
                      >
                        <div className="text-[11px] font-medium text-[var(--ink-faint)]">
                          {metric.label}
                        </div>
                        <div className="mt-1 font-mono text-lg font-bold text-[var(--oxford)] tabular-nums">
                          {metric.val}
                          <span className="text-xs font-normal text-[var(--ink-faint)]">/100</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {critiqueResult.recommendedFacultyOrLabs.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[var(--ink)]">
                        Recommended faculty &amp; laboratories to reference
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {critiqueResult.recommendedFacultyOrLabs.map((rec, idx) => (
                          <a
                            key={`${rec.name}-${idx}`}
                            href={rec.route}
                            onClick={onClose}
                            className="group flex items-center justify-between gap-2 rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--oxford)]"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[var(--ink)] group-hover:text-[var(--oxford)]">
                                {rec.name.replace(/\u2014/g, " - ")}
                              </div>
                              {rec.subtitle && (
                                <div className="truncate text-[11px] text-[var(--ink-soft)]">
                                  {rec.subtitle.replace(/\u2014/g, " - ")}
                                </div>
                              )}
                            </div>
                            <ArrowUpRight
                              className="h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)] group-hover:text-[var(--oxford)]"
                              strokeWidth={1.75}
                            />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {critiqueResult.revisionActions.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-[var(--ink)]">
                        Recommended revision actions
                      </div>
                      <ul className="space-y-1.5">
                        {critiqueResult.revisionActions.map((act, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2 text-xs leading-relaxed text-[var(--ink-soft)]"
                          >
                            <span className="font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                              {idx + 1}.
                            </span>
                            <span>{act.replace(/\u2014/g, " - ")}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {critiqueResult.polishedOpeningExcerpt && (
                    <div className="rounded-xl border border-[var(--rule)] bg-[var(--paper-raised)] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--ink)]">
                          Suggested scholarly opening
                        </span>
                        <button
                          type="button"
                          onClick={() => handleInsertPolishedOpening(statementField.key)}
                          className="rounded-full border border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_10%,var(--paper-raised))] px-3 py-1 text-xs font-semibold text-[var(--oxford)] transition-colors hover:bg-[var(--oxford)] hover:text-white"
                        >
                          Insert Polished Opening
                        </button>
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--ink-soft)]">
                        {critiqueResult.polishedOpeningExcerpt.replace(/\u2014/g, " - ")}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {errorMsg && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-[color-mix(in_srgb,var(--oxblood)_40%,var(--rule))] bg-[color-mix(in_srgb,var(--oxblood)_10%,var(--paper))] px-4 py-3 text-xs font-medium text-[var(--oxblood)]"
          >
            {errorMsg}
          </div>
        )}
      </div>

      {/* Sticky Footer */}
      <footer
        className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] bg-[var(--paper-raised)] px-5 pt-4 sm:px-8"
        style={{
          paddingBottom: "max(1rem, env(safe-area-inset-bottom))",
        }}
      >
        <button
          type="button"
          onClick={handleSaveDraftAndClose}
          className="rounded-full px-3 py-2 text-xs font-semibold text-[var(--ink-soft)] transition-colors hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
        >
          Save draft &amp; close
        </button>

        <div className="flex items-center gap-2.5">
          {i > 0 && (
            <button
              type="button"
              onClick={() => {
                setLocalError("");
                setI(i - 1);
              }}
              className="btn-ink btn-ghost"
            >
              <span>← Previous</span>
            </button>
          )}
          {i < steps.length - 1 ? (
            <button type="button" onClick={handleNextStep} className="btn-ink">
              <span>Continue →</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={pending || uploadingKey !== null}
              className="btn-ink btn-gold disabled:opacity-60"
            >
              <span>{pending ? "Submitting…" : "Submit application"}</span>
            </button>
          )}
        </div>
      </footer>
    </Shell>
  );
}

function Shell({
  children,
  titleId,
  onClose,
}: {
  children: React.ReactNode;
  titleId: string;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center backdrop-blur-sm sm:items-center sm:p-6"
      style={{ background: "var(--scrim)" }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[26px] border border-[var(--rule-strong)] bg-[var(--paper-raised)] sm:max-h-[88dvh] sm:rounded-[26px]"
        style={{
          boxShadow: "var(--bezel-inner-highlight), var(--nav-shadow)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--rule-strong)]" />
        </div>
        {children}
      </div>
    </div>
  );
}
