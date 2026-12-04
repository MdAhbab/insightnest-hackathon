import { useEffect, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Clock,
  HelpCircle,
  Mail,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { PageIntro } from "../components/PageIntro";
import { BezelCard, PillButton, PillLink } from "../components/DesignPrimitives";
import { ScrollableTabRow } from "../components/AcademicPrimitives";
import { useSession } from "../providers/SessionProvider";
import { useRouter } from "../router";
import { ApiError } from "../api/client";
import { contactSubmit } from "../api/endpoints";

type DeskKey = "general" | "admissions" | "scholarships" | "funding" | "institutional";

const ENQUIRY_DESKS: {
  key: DeskKey;
  label: string;
  defaultSubject: string;
  sla: string;
  detail: string;
}[] = [
  {
    key: "general",
    label: "General Enquiry",
    defaultSubject: "",
    sla: "Within 1 working day",
    detail: "Catalogue questions, account verification, and scholarly dossier support.",
  },
  {
    key: "admissions",
    label: "Admissions & Programmes",
    defaultSubject: "Degree Programme Admissions Enquiry",
    sla: "Within 1 working day",
    detail: "Application references (AP-XXX), entry requirements, and faculty supervision.",
  },
  {
    key: "scholarships",
    label: "Scholarships & Stipends",
    defaultSubject: "Scholarship Eligibility & Award Enquiry",
    sla: "Within 1 working day",
    detail: "Fellowship criteria, regional eligibility, and reference codes (SC-XXXX).",
  },
  {
    key: "funding",
    label: "Research Grants & NDA",
    defaultSubject: "Research Funding & NDA Compliance Enquiry",
    sla: "Within 8 business hours",
    detail: "Milestone tranches, disclosure verification, and NDA technical dossier access.",
  },
  {
    key: "institutional",
    label: "Institutional Partnerships",
    defaultSubject: "Institutional Portal & Partnership Enquiry",
    sla: "Priority (< 4 business hours)",
    detail: "Verified university portals, departmental onboarding, and foundation RFPs.",
  },
];

function parseDeskTopic(raw: string | null): DeskKey {
  const clean = (raw ?? "").trim().toLowerCase();
  if (
    clean === "admissions" ||
    clean === "scholarships" ||
    clean === "funding" ||
    clean === "institutional"
  ) {
    return clean;
  }
  if (clean.includes("partner") || clean.includes("inst")) return "institutional";
  if (clean.includes("grant") || clean.includes("fund")) return "funding";
  if (clean.includes("schol")) return "scholarships";
  if (clean.includes("prog") || clean.includes("admis")) return "admissions";
  return "general";
}

function emailValid(e: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

function sanitizeText(raw?: string | null): string {
  return (raw ?? "").replace(/[\u2013\u2014]/g, "-").trim();
}

export default function Contact() {
  const { session } = useSession();
  const { query } = useRouter();
  const topicParam = query.get("topic");

  const initialDesk = parseDeskTopic(topicParam);
  const initialDeskMeta = ENQUIRY_DESKS.find((d) => d.key === initialDesk) ?? ENQUIRY_DESKS[0];

  const [desk, setDesk] = useState<DeskKey>(initialDesk);
  const [v, setV] = useState({
    name: session.signedIn ? (session.name ?? "") : "",
    email: session.signedIn ? (session.email ?? "") : "",
    subject: initialDeskMeta.defaultSubject,
    body: "",
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState("");

  // Sync signed-in user name & email if initially blank
  useEffect(() => {
    if (!session.signedIn) return;
    setV((prev) => ({
      ...prev,
      name: (prev.name ?? "").trim() ? prev.name : (session.name ?? ""),
      email: (prev.email ?? "").trim() ? prev.email : (session.email ?? ""),
    }));
  }, [session.signedIn, session.name, session.email]);

  // Sync ?topic= query param to Enquiry Desk selection
  useEffect(() => {
    const nextDesk = parseDeskTopic(topicParam);
    const meta = ENQUIRY_DESKS.find((d) => d.key === nextDesk) ?? ENQUIRY_DESKS[0];
    setDesk(nextDesk);
    if (meta.defaultSubject) {
      setV((prev) => {
        const isPresetOrBlank =
          !(prev.subject ?? "").trim() ||
          ENQUIRY_DESKS.some((d) => d.defaultSubject === prev.subject);
        return isPresetOrBlank ? { ...prev, subject: meta.defaultSubject } : prev;
      });
    }
  }, [topicParam]);

  const selectDesk = (nextKey: DeskKey) => {
    const meta = ENQUIRY_DESKS.find((d) => d.key === nextKey) ?? ENQUIRY_DESKS[0];
    setDesk(nextKey);
    setV((prev) => {
      const isPresetOrBlank =
        !(prev.subject ?? "").trim() ||
        ENQUIRY_DESKS.some((d) => d.defaultSubject === prev.subject);
      return isPresetOrBlank ? { ...prev, subject: meta.defaultSubject } : prev;
    });
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!(v.name ?? "").trim()) errs.name = "Your name is required.";
    if (!(v.email ?? "").trim()) errs.email = "Return email address is required.";
    else if (!emailValid((v.email ?? "").trim())) errs.email = "Enter a valid email address.";
    if (!(v.subject ?? "").trim()) errs.subject = "Subject is required.";
    if (!(v.body ?? "").trim()) errs.body = "Message body is required.";
    return errs;
  };

  const submitEnquiry = async () => {
    if (pending) return;
    setServerError("");
    const errs = validate();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const activeDesk = ENQUIRY_DESKS.find((d) => d.key === desk) ?? ENQUIRY_DESKS[0];
    const cleanSubject = sanitizeText(v.subject);
    const formattedSubject =
      desk !== "general" &&
      !cleanSubject.toLowerCase().includes(activeDesk.label.split(" ")[0].toLowerCase())
        ? `[${activeDesk.label}] ${cleanSubject}`
        : cleanSubject;

    setPending(true);
    try {
      await contactSubmit({
        name: sanitizeText(v.name),
        email: (v.email ?? "").trim(),
        subject: formattedSubject,
        message: sanitizeText(v.body),
      });
      setSent(true);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fieldErrors && Object.keys(err.fieldErrors).length > 0) {
          setFieldErrors(err.fieldErrors);
        } else {
          setServerError(
            sanitizeText(err.message) || "Could not submit your enquiry. Please try again."
          );
        }
      } else {
        setServerError("Failed to send message. Please check your connection and try again.");
      }
    } finally {
      setPending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitEnquiry();
  };

  const activeDeskInfo = ENQUIRY_DESKS.find((d) => d.key === desk) ?? ENQUIRY_DESKS[0];
  const controlClass =
    "mt-1.5 w-full rounded-xl border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-2.5 text-[16px] sm:text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] transition-colors focus:border-[var(--oxford)] focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--oxford)_20%,transparent)]";

  return (
    <main className="relative z-[1] pb-28 text-[var(--ink)]">
      <PageIntro
        kicker="Academic Correspondence & Partnerships"
        title="Write to our editorial and institutional desks"
        lede="Route your enquiry directly to admissions support, grant compliance, or university partnerships. Include your reference code (such as AP-001 or SC-0001) when writing about an active application."
      />

      <section className="mx-auto grid max-w-[1280px] grid-cols-1 gap-8 px-4 sm:px-8 lg:grid-cols-12 lg:gap-10">
        {/* Left Form Column */}
        <div className="min-w-0 lg:col-span-7">
          {sent ? (
            <BezelCard innerClassName="surface-academic-aura p-6 sm:p-10">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--moss)_14%,transparent)] text-[var(--moss)]">
                <CheckCircle2 className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <div className="mt-4 font-mono text-xs font-semibold text-[var(--oxford)]">
                Filed · {activeDeskInfo.label}
              </div>
              <h2 className="serif mt-2 text-2xl font-medium text-[var(--ink)] sm:text-3xl">
                Your enquiry has been logged
              </h2>
              <p className="mt-3 max-w-[50ch] break-words text-sm leading-relaxed text-[var(--ink-soft)]">
                Our {activeDeskInfo.label.toLowerCase()} team will reply to{" "}
                <strong className="font-semibold text-[var(--ink)]">{v.email}</strong> (
                {activeDeskInfo.sla.toLowerCase()}).
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <PillButton
                  variant="ghost"
                  onClick={() => {
                    setSent(false);
                    setV((prev) => ({ ...prev, body: "" }));
                  }}
                >
                  Send another message
                </PillButton>
                <PillLink href="#/explore" variant="primary">
                  Return to catalogue
                </PillLink>
              </div>
            </BezelCard>
          ) : (
            <BezelCard innerClassName="p-5 sm:p-8">
              {/* Enquiry Desk Selector Pills */}
              <div>
                <div className="text-xs font-semibold text-[var(--ink)]">Select enquiry desk</div>
                <div className="mt-2.5 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] p-1.5">
                  <ScrollableTabRow ariaLabel="Enquiry desks">
                    {ENQUIRY_DESKS.map((item) => {
                      const active = desk === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => selectDesk(item.key)}
                          className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                            active
                              ? "bg-[var(--paper-elevated)] text-[var(--oxford)] shadow-xs ring-1 ring-[var(--rule-strong)]"
                              : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </ScrollableTabRow>
                </div>
                <p className="mt-2 text-xs text-[var(--ink-faint)]">
                  {activeDeskInfo.detail} ·{" "}
                  <span className="font-mono text-[var(--oxford)]">SLA: {activeDeskInfo.sla}</span>
                </p>
              </div>

              <form className="mt-6 space-y-5" onSubmit={handleSubmit} noValidate>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="contact-name"
                      className="block text-xs font-semibold text-[var(--ink)]"
                    >
                      Your full name <span className="text-[var(--oxblood)]">*</span>
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      value={v.name}
                      onChange={(e) => {
                        setV({ ...v, name: e.target.value });
                        setFieldErrors((prev) => ({ ...prev, name: "" }));
                      }}
                      placeholder="Dr. Farhan Rahman"
                      className={controlClass}
                    />
                    {fieldErrors.name && (
                      <p className="mt-1.5 text-xs font-medium text-[var(--oxblood)]">
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="contact-email"
                      className="block text-xs font-semibold text-[var(--ink)]"
                    >
                      Return email address <span className="text-[var(--oxblood)]">*</span>
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      value={v.email}
                      onChange={(e) => {
                        setV({ ...v, email: e.target.value });
                        setFieldErrors((prev) => ({ ...prev, email: "" }));
                      }}
                      placeholder="you@university.edu"
                      className={controlClass}
                    />
                    {fieldErrors.email && (
                      <p className="mt-1.5 text-xs font-medium text-[var(--oxblood)]">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="contact-subject"
                    className="block text-xs font-semibold text-[var(--ink)]"
                  >
                    Subject &amp; reference <span className="text-[var(--oxblood)]">*</span>
                  </label>
                  <input
                    id="contact-subject"
                    type="text"
                    value={v.subject}
                    onChange={(e) => {
                      setV({ ...v, subject: e.target.value });
                      setFieldErrors((prev) => ({ ...prev, subject: "" }));
                    }}
                    placeholder="e.g. Question regarding SC-0002 eligibility or department portal"
                    className={controlClass}
                  />
                  {fieldErrors.subject && (
                    <p className="mt-1.5 text-xs font-medium text-[var(--oxblood)]">
                      {fieldErrors.subject}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="contact-body"
                    className="block text-xs font-semibold text-[var(--ink)]"
                  >
                    Message <span className="text-[var(--oxblood)]">*</span>
                  </label>
                  <textarea
                    id="contact-body"
                    rows={6}
                    value={v.body}
                    onChange={(e) => {
                      setV({ ...v, body: e.target.value });
                      setFieldErrors((prev) => ({ ...prev, body: "", message: "" }));
                    }}
                    placeholder="Share your institution, programme or grant reference, and how our team can help..."
                    className={`${controlClass} resize-y leading-relaxed`}
                  />
                  {(fieldErrors.body || fieldErrors.message) && (
                    <p className="mt-1.5 text-xs font-medium text-[var(--oxblood)]">
                      {fieldErrors.body || fieldErrors.message}
                    </p>
                  )}
                </div>

                {serverError && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[color-mix(in_srgb,var(--oxblood)_38%,var(--rule))] bg-[color-mix(in_srgb,var(--oxblood)_9%,var(--paper))] px-4 py-3 text-xs font-medium text-[var(--oxblood)]"
                  >
                    <span>{serverError}</span>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => void submitEnquiry()}
                      className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3 text-xs font-semibold text-[var(--ink)] hover:border-[var(--oxford)] disabled:opacity-60"
                    >
                      <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                      <span>Retry</span>
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-[var(--ink-faint)]">
                    Reviewed by human editors on working days.
                  </span>
                  <PillButton type="submit" variant="accent" disabled={pending}>
                    {pending ? "Sending enquiry..." : "Send message"}
                  </PillButton>
                </div>
              </form>
            </BezelCard>
          )}
        </div>

        {/* Right Compact Institutional Desks & Response SLA Card */}
        <aside className="min-w-0 space-y-5 lg:col-span-5">
          <BezelCard innerClassName="p-5 sm:p-7">
            <div className="flex items-center gap-2 border-b border-[var(--rule)] pb-3.5 text-xs font-semibold text-[var(--oxford)]">
              <Building2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Institutional Desks &amp; Response SLA</span>
            </div>

            <ul className="mt-4 divide-y divide-[var(--rule)] text-sm">
              <li className="py-3.5 first:pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--ink)]">Applicant &amp; Scholar Desk</span>
                  <span className="shrink-0 rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-soft)]">
                    &lt; 24h SLA
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-soft)]">
                  Support for degree applications (
                  <span className="font-mono text-[11px] text-[var(--ink)]">AP-XXX</span>),
                  scholarship filings (
                  <span className="font-mono text-[11px] text-[var(--ink)]">SC-XXXX</span>), and
                  ORCID dossier setup.
                </p>
              </li>

              <li className="py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--ink)]">
                    University &amp; Sponsor Partnerships
                  </span>
                  <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,transparent)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)]">
                    &lt; 4h Priority
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-soft)]">
                  Departmental representative verification, cohort pipelines, and hosted foundation RFPs.
                </p>
              </li>

              <li className="py-3.5 last:pb-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--ink)]">
                    Research Integrity &amp; NDA Vault
                  </span>
                  <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--moss)_12%,transparent)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--moss)]">
                    &lt; 8h SLA
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-soft)]">
                  Grant disclosure reviews, ethics/IRB documentation, and confidential technical dossiers.
                </p>
              </li>
            </ul>

            <div className="mt-4 space-y-2.5 rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-4 text-xs text-[var(--ink-soft)]">
              <div className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--oxford)]" strokeWidth={1.75} />
                <span>Working hours: Monday to Friday, 08:30 to 18:00 UTC</span>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--oxford)]" strokeWidth={1.75} />
                <span className="break-all font-mono">editorial@insightnest.org</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className="h-3.5 w-3.5 shrink-0 text-[var(--moss)]"
                  strokeWidth={1.75}
                />
                <span>Zero third-party marketing sharing on scholar correspondence</span>
              </div>
            </div>
          </BezelCard>

          <BezelCard innerClassName="p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--paper-deep)] text-[var(--oxford)]">
                <HelpCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[var(--ink)]">
                  Looking for instant answers?
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-soft)]">
                  Browse common questions on reading gates, application timelines, regional PPP pricing, and 0% F&amp;A research funding.
                </p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <PillLink href="#/faq" variant="ghost">
                    Browse FAQ
                  </PillLink>
                  <PillLink href="#/pricing" variant="ghost">
                    Plans &amp; Grant Fees
                  </PillLink>
                </div>
              </div>
            </div>
          </BezelCard>
        </aside>
      </section>
    </main>
  );
}
