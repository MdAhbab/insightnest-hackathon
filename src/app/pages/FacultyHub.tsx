import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clipboard,
  Clock,
  Coins,
  Compass,
  Cpu,
  ExternalLink,
  FileCheck2,
  FileText,
  FlaskConical,
  Layers,
  Lock,
  MessageSquare,
  Microscope,
  Newspaper,
  RotateCcw,
  Send,
  ShieldCheck,
  Unlock,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import {
  CitationBlock,
  OrcidBadge,
  ScrollableTabRow,
  formatAffiliationLine,
  getAcademicInitials,
  sanitizeExternalHttpUrl,
} from "../components/AcademicPrimitives";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import { useRouter } from "../router";
import { useSession } from "../providers/SessionProvider";
import { useSubscription } from "../providers/SubscriptionProvider";
import { useToast } from "../components/Toast";
import { ApiError } from "../api/client";
import { fmtDate, fmtMoney } from "../api/format";
import { messagesCreate, type ConversationDto } from "../api/endpoints";
import {
  facultyGetHub,
  facultyInterviewFinish,
  facultyInterviewReply,
  facultyInterviewsMe,
  facultyInterviewStart,
  facultyMaterialMarkRead,
  facultyMaterialVerifyReview,
  formatMaterialType,
  type FacultyHubDto,
  type FacultyMaterialDto,
  type InterviewSessionDto,
  type PaperReviewVerdictDto,
} from "../api/facultyApi";
import {
  aiCorrespondenceCopilot,
  aiSynthesizePaper,
  type CorrespondenceCopilotResponse,
  type PaperSynthesisResponse,
} from "../api/aiWorkflowsApi";
import { mlGetSimilarEntities, type SimilarEntityItemDto } from "../api/mlApi";
import {
  fundingListCampaigns,
  tierLabel,
  type FundingCampaignSummaryDto,
} from "../api/fundingApi";
import {
  blogCategoryLabel,
  blogsList,
  type BlogPostDto,
} from "../api/communityApi";

type HubTab = "readings" | "message" | "interview";
type ReadingFilter = "ALL" | "REQUIRED" | "UNREAD";

function normalizeExternalUrl(url: string): string {
  return sanitizeExternalHttpUrl(url) ?? "";
}

function cleanDoi(raw?: string | null): string {
  if (!raw) return "";
  const stripped = raw
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .trim();
  const match = stripped.match(/^(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)$/);
  return match ? match[1] : "";
}

function deriveDoiHref(material: FacultyMaterialDto): { doi: string; href: string } | null {
  const direct = cleanDoi(material.doi);
  if (direct) {
    return { doi: direct, href: `https://doi.org/${direct}` };
  }
  const ext = (material.externalUrl ?? "").replace(/[\u0000-\u001F\u007F]/g, "").trim();
  const match = ext.match(/(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)/);
  if (match) {
    return { doi: match[1], href: `https://doi.org/${match[1]}` };
  }
  return null;
}

function toHashHref(route: string): string {
  const trimmed = (route ?? "").replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (!trimmed || /\s/.test(trimmed) || /[<>"'`]/.test(trimmed)) return "#/";
  if (/^(?:javascript|data|vbscript|file|blob):/i.test(trimmed)) return "#/";
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return "#/";
  if (trimmed.startsWith("#/")) return trimmed;
  if (trimmed.startsWith("#")) return `#/${trimmed.slice(1).replace(/^\/+/, "")}`;
  return `#${trimmed.startsWith("/") ? "" : "/"}${trimmed}`;
}

function countWords(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function scoreColor(score: number): string {
  if (score >= 80) return "var(--moss)";
  if (score >= 60) return "var(--oxford)";
  return "var(--oxblood)";
}

function isCoarsePointerDevice(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(pointer: coarse)").matches;
}

function HubSkeleton() {
  return (
    <main
      className="min-h-[100dvh] max-w-5xl mx-auto px-4 sm:px-6 md:px-10 pt-24 md:pt-28 pb-28 space-y-6"
      aria-busy="true"
      aria-label="Loading faculty hub"
    >
      <div className="h-4 w-32 rounded-lg bg-[var(--paper-deep)] animate-pulse" />
      <div className="flex items-start gap-4 animate-pulse">
        <div className="h-16 w-16 rounded-2xl bg-[var(--paper-deep)] shrink-0" />
        <div className="space-y-3 flex-1">
          <div className="h-9 w-64 rounded-xl bg-[var(--paper-deep)]" />
          <div className="h-4 w-48 rounded-lg bg-[var(--paper-deep)]" />
          <div className="h-4 w-full max-w-xl rounded-lg bg-[var(--paper-deep)]" />
        </div>
      </div>
      <BezelCard innerClassName="p-5 animate-pulse">
        <div className="h-10 w-full rounded-xl bg-[var(--paper-deep)]" />
      </BezelCard>
      <div className="h-12 w-80 rounded-full bg-[var(--paper-deep)] animate-pulse" />
      <div className="space-y-4">
        {[1, 2].map((i) => (
          <BezelCard key={i} innerClassName="p-6 space-y-3 animate-pulse">
            <div className="h-5 w-2/3 rounded-lg bg-[var(--paper-deep)]" />
            <div className="h-4 w-1/3 rounded-lg bg-[var(--paper-deep)]" />
            <div className="h-10 w-full rounded-lg bg-[var(--paper-deep)]" />
          </BezelCard>
        ))}
      </div>
    </main>
  );
}

export default function FacultyHub() {
  const { params, query } = useRouter();
  const { session } = useSession();
  const { refreshSubscription } = useSubscription();
  const toast = useToast();

  const facultyId = Number(params.id);
  const initialTab = ((): HubTab => {
    const t = query.get("tab");
    if (t === "message" || t === "interview" || t === "readings") return t;
    return "readings";
  })();

  const [tab, setTab] = useState<HubTab>(initialTab);
  const [hub, setHub] = useState<FacultyHubDto | null>(null);
  const [piCampaigns, setPiCampaigns] = useState<FundingCampaignSummaryDto[]>([]);
  const [piBlogs, setPiBlogs] = useState<BlogPostDto[]>([]);
  const [similarFaculty, setSimilarFaculty] = useState<SimilarEntityItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Readings, Review Judge & Agent 1A state
  const [readingFilter, setReadingFilter] = useState<ReadingFilter>("ALL");
  const [selectedMaterialId, setSelectedMaterialId] = useState<number | null>(null);
  const [readerScrollPct, setReaderScrollPct] = useState(0);
  const [reviewText, setReviewText] = useState("");
  const [verifyingReview, setVerifyingReview] = useState(false);
  const [markingGuideRead, setMarkingGuideRead] = useState(false);
  const [verdictMap, setVerdictMap] = useState<Record<number, PaperReviewVerdictDto>>({});
  const [synthesisMap, setSynthesisMap] = useState<Record<number, PaperSynthesisResponse>>({});
  const [synthesizingId, setSynthesizingId] = useState<number | null>(null);
  const readerScrollRef = useRef<HTMLDivElement>(null);
  const openedFromQueryRef = useRef<string | null>(null);

  // Direct Message composer + Agent 1B Candidate Outreach state
  const [dmSubject, setDmSubject] = useState("");
  const [dmBody, setDmBody] = useState("");
  const [attachScorecard, setAttachScorecard] = useState(true);
  const [dmSending, setDmSending] = useState(false);
  const [dmError, setDmError] = useState("");
  const [sentConversation, setSentConversation] = useState<ConversationDto | null>(null);
  const [outreachCopilot, setOutreachCopilot] = useState<CorrespondenceCopilotResponse | null>(null);
  const [draftingOutreach, setDraftingOutreach] = useState(false);

  // AI Interview Simulator state
  const [pastSessions, setPastSessions] = useState<InterviewSessionDto[]>([]);
  const [activeSession, setActiveSession] = useState<InterviewSessionDto | null>(null);
  const [topicFocus, setTopicFocus] = useState("");
  const [interviewInput, setInterviewInput] = useState("");
  const [interviewBusy, setInterviewBusy] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [showTranscriptOnScorecard, setShowTranscriptOnScorecard] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = query.get("tab");
    if (t === "message" || t === "interview" || t === "readings") {
      setTab(t);
    }
  }, [query]);

  const selectTab = (next: HubTab) => {
    setTab(next);
    const nextHash =
      next === "readings" ? `#/faculty/${facultyId}` : `#/faculty/${facultyId}?tab=${next}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
  };

  const loadHub = useCallback(async () => {
    if (!facultyId || Number.isNaN(facultyId)) {
      setError("Invalid faculty identifier.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [data, allCampaigns, blogs, similar] = await Promise.all([
        facultyGetHub(facultyId),
        fundingListCampaigns().catch(() => [] as FundingCampaignSummaryDto[]),
        blogsList({ authorId: facultyId }).catch(() => [] as BlogPostDto[]),
        mlGetSimilarEntities("FACULTY", facultyId, 4).catch(() => [] as SimilarEntityItemDto[]),
      ]);
      setHub(data);
      setPiCampaigns(allCampaigns.filter((c) => c.researcher?.id === facultyId));
      setPiBlogs(blogs);
      setSimilarFaculty(similar);
      setDmSubject((prev) => {
        if (prev) return prev;
        const firstWork = data.materials[0]?.title;
        return firstWork
          ? `Research inquiry: ${firstWork.slice(0, 70)}`
          : "Research collaboration inquiry";
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load faculty hub.");
    } finally {
      setLoading(false);
    }
  }, [facultyId, session.signedIn]);

  const loadMyInterviews = useCallback(async () => {
    if (!session.signedIn || !facultyId || Number.isNaN(facultyId)) {
      setPastSessions([]);
      setActiveSession(null);
      return;
    }
    try {
      const sessions = await facultyInterviewsMe(facultyId);
      setPastSessions(sessions);
      setActiveSession((prev) => {
        if (prev) {
          return sessions.find((s) => s.id === prev.id) ?? prev;
        }
        return sessions.find((s) => s.status === "ACTIVE") ?? null;
      });
    } catch {
      // Non-fatal
    }
  }, [facultyId, session.signedIn]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  useEffect(() => {
    void loadMyInterviews();
  }, [loadMyInterviews]);

  // Support ?openMaterial=<id> deep-link
  useEffect(() => {
    const rawMat = query.get("openMaterial");
    if (!rawMat || !hub) return;
    if (openedFromQueryRef.current === rawMat) return;
    const matId = Number(rawMat);
    if (!Number.isNaN(matId)) {
      const found = hub.materials.find((m) => m.id === matId);
      if (found) {
        openedFromQueryRef.current = rawMat;
        setSelectedMaterialId(found.id);
        setReviewText(found.myReflectionNote ?? "");
        setReaderScrollPct(0);
      }
    }
  }, [query, hub]);

  useEffect(() => {
    if (activeSession?.turns.length) {
      chatScrollRef.current?.scrollTo({ top: 9e6, behavior: "smooth" });
    }
  }, [activeSession?.turns.length]);

  const selectedMaterial: FacultyMaterialDto | null = useMemo(() => {
    if (!hub || selectedMaterialId == null) return null;
    return hub.materials.find((m) => m.id === selectedMaterialId) ?? null;
  }, [hub, selectedMaterialId]);

  useEffect(() => {
    if (selectedMaterial) {
      setReviewText(selectedMaterial.myReflectionNote ?? "");
      setReaderScrollPct(0);
    }
  }, [selectedMaterial?.id]);

  // Modal Escape handling and body scroll lock
  useEffect(() => {
    if (!selectedMaterial) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedMaterialId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selectedMaterial]);

  const openMaterialReader = (material: FacultyMaterialDto) => {
    setSelectedMaterialId(material.id);
    setReviewText(material.myReflectionNote ?? "");
    setReaderScrollPct(0);
  };

  const handleReaderScroll = () => {
    const el = readerScrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 8) {
      setReaderScrollPct(100);
      return;
    }
    setReaderScrollPct(Math.min(100, Math.max(0, Math.round((el.scrollTop / max) * 100))));
  };

  const handleSynthesizePaper = async (material: FacultyMaterialDto) => {
    if (!session.signedIn) {
      window.location.hash = `#/login?next=${encodeURIComponent(
        `/faculty/${facultyId}?openMaterial=${material.id}`
      )}`;
      return;
    }
    if (synthesizingId != null) return;
    setSynthesizingId(material.id);
    try {
      const result = await aiSynthesizePaper({ materialId: material.id });
      setSynthesisMap((prev) => ({ ...prev, [material.id]: result }));
      void refreshSubscription();
      toast("Methodology synthesis & viva questions ready.", "ok");
    } catch (e) {
      toast(
        e instanceof ApiError ? e.message : "Could not synthesize paper methodology.",
        "err"
      );
    } finally {
      setSynthesizingId(null);
    }
  };

  const handleVerifyReview = async (material: FacultyMaterialDto) => {
    if (!session.signedIn) {
      window.location.hash = `#/login?next=${encodeURIComponent(
        `/faculty/${facultyId}?openMaterial=${material.id}`
      )}`;
      return;
    }
    const words = countWords(reviewText);
    if (words < 22) {
      toast(
        `Please write at least 25 words discussing methodology, sections, and limitations (${words} words currently).`,
        "err"
      );
      return;
    }
    setVerifyingReview(true);
    try {
      const wasUnlocked = hub?.gateStatus.dmUnlocked ?? false;
      const verdict = await facultyMaterialVerifyReview(material.id, reviewText);
      setVerdictMap((prev) => ({ ...prev, [material.id]: verdict }));

      if (verdict.verified) {
        const nowIso = new Date().toISOString();
        setHub((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            gateStatus: verdict.gateStatus ?? prev.gateStatus,
            materials: prev.materials.map((m) =>
              m.id === material.id
                ? {
                    ...m,
                    readByMe: true,
                    readerCount: m.readByMe ? m.readerCount : (m.readerCount ?? 0) + 1,
                    readAt: m.readAt ?? nowIso,
                    myReflectionNote: reviewText.trim(),
                    myComprehensionScore: verdict.comprehensionScore,
                    myReviewVerified: true,
                    myMatchedSections: verdict.matchedSections,
                    myJudgeFeedback: verdict.feedback,
                  }
                : m
            ),
          };
        });
        if (!wasUnlocked && verdict.gateStatus?.dmUnlocked) {
          toast(
            `Review verified (${verdict.comprehensionScore}/100). Direct messaging unlocked for ${verdict.gateStatus.facultyName}.`,
            "ok"
          );
        } else {
          toast(`Paper review verified (${verdict.comprehensionScore}/100).`, "ok");
        }
      } else {
        toast(
          verdict.abstractCopyPasteDetected
            ? "Abstract copy-pasting detected. Please write an original methodological review."
            : "Review needs deeper coverage of the paper's methodology and sections.",
          "err"
        );
      }
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not verify paper review.", "err");
    } finally {
      setVerifyingReview(false);
    }
  };

  const handleMarkNonPaperRead = async (material: FacultyMaterialDto) => {
    if (!session.signedIn) {
      window.location.hash = `#/login?next=${encodeURIComponent(`/faculty/${facultyId}`)}`;
      return;
    }
    setMarkingGuideRead(true);
    try {
      const wasUnlocked = hub?.gateStatus.dmUnlocked ?? false;
      const updatedGate = await facultyMaterialMarkRead(material.id, reviewText);
      const nowIso = new Date().toISOString();
      setHub((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          gateStatus: updatedGate,
          materials: prev.materials.map((m) =>
            m.id === material.id
              ? {
                  ...m,
                  readByMe: true,
                  readerCount: m.readByMe ? m.readerCount : (m.readerCount ?? 0) + 1,
                  readAt: m.readAt ?? nowIso,
                  myReflectionNote: reviewText.trim() || m.myReflectionNote,
                }
              : m
          ),
        };
      });
      if (!wasUnlocked && updatedGate.dmUnlocked) {
        toast(`Direct messaging unlocked for ${updatedGate.facultyName}.`, "ok");
      } else {
        toast("Reading record saved.", "ok");
      }
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not record reading status.", "err");
    } finally {
      setMarkingGuideRead(false);
    }
  };

  const bestCompletedSession = useMemo(() => {
    const completed = pastSessions.filter((s) => s.status === "COMPLETED");
    if (completed.length === 0) {
      return activeSession?.status === "COMPLETED" ? activeSession : null;
    }
    return completed.reduce((best, cur) =>
      (cur.overallScore ?? 0) >= (best.overallScore ?? 0) ? cur : best
    );
  }, [pastSessions, activeSession]);

  const handleDraftGroundedInquiry = async () => {
    if (!hub || draftingOutreach) return;
    setDraftingOutreach(true);
    try {
      const res = await aiCorrespondenceCopilot({
        mode: "CANDIDATE_OUTREACH",
        facultyId: hub.userId,
        draftContext: dmBody.trim() || undefined,
      });
      setOutreachCopilot(res);
      if (res.suggestedSubject && !dmSubject.trim()) {
        setDmSubject(res.suggestedSubject);
      }
      if (!dmBody.trim() && res.draftedMessage) {
        setDmBody(res.draftedMessage);
      }
      void refreshSubscription();
      toast("Grounded inquiry drafted from your verified reviews.", "ok");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not draft grounded inquiry.", "err");
    } finally {
      setDraftingOutreach(false);
    }
  };

  const handleSendDirectMessage = async () => {
    if (!hub || dmSending) return;
    setDmError("");
    if (!dmSubject.trim()) {
      setDmError("Please add a concise subject line.");
      return;
    }
    if (!dmBody.trim()) {
      setDmError("Please write your message before sending.");
      return;
    }
    setDmSending(true);
    try {
      const conv = await messagesCreate({
        recipientId: hub.userId,
        subject: dmSubject.trim(),
        body: dmBody.trim(),
        ...(attachScorecard && bestCompletedSession?.id
          ? { interviewSessionId: bestCompletedSession.id }
          : {}),
      });
      setSentConversation(conv);
      setDmBody("");
      toast(`Direct message sent to ${hub.fullName}.`, "ok");
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "Could not send message.";
      setDmError(msg);
      toast(msg, "err");
    } finally {
      setDmSending(false);
    }
  };

  const handleStartInterview = async () => {
    if (!hub || interviewBusy) return;
    if (!session.signedIn) {
      window.location.hash = `#/login?next=${encodeURIComponent(
        `/faculty/${facultyId}?tab=interview`
      )}`;
      return;
    }
    setInterviewBusy(true);
    setShowTranscriptOnScorecard(false);
    try {
      const created = await facultyInterviewStart(hub.userId, topicFocus);
      setActiveSession(created);
      setPastSessions((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      toast(
        created.provider === "gemini"
          ? "Academic viva started with Gemini."
          : "Academic viva started in local simulator mode.",
        "ok"
      );
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not start interview.", "err");
    } finally {
      setInterviewBusy(false);
    }
  };

  const handleInterviewReply = async () => {
    if (!activeSession || !interviewInput.trim() || interviewBusy) return;
    const text = interviewInput.trim();
    setInterviewInput("");
    setInterviewBusy(true);
    try {
      const updated = await facultyInterviewReply(activeSession.id, text);
      setActiveSession(updated);
      setPastSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    } catch (e) {
      setInterviewInput(text);
      toast(e instanceof ApiError ? e.message : "Failed to send response.", "err");
    } finally {
      setInterviewBusy(false);
    }
  };

  const handleFinishInterview = async () => {
    if (!activeSession || finishing) return;
    setFinishing(true);
    try {
      const completed = await facultyInterviewFinish(activeSession.id);
      setActiveSession(completed);
      setPastSessions((prev) => prev.map((s) => (s.id === completed.id ? completed : s)));
      toast("Viva scorecard is ready.", "ok");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Failed to score interview.", "err");
    } finally {
      setFinishing(false);
    }
  };

  const copyBriefToMessage = async (brief: string) => {
    setDmBody(brief);
    if (hub && !dmSubject.trim()) {
      setDmSubject(`Research inquiry following ${hub.fullName}'s readings`);
    }
    setAttachScorecard(true);
    setSentConversation(null);
    selectTab("message");
    try {
      await navigator.clipboard.writeText(brief);
    } catch {
      // Clipboard may be restricted; composer is already populated.
    }
    toast("Readiness brief copied into your Direct message draft.", "ok");
  };

  const copyBriefOnly = async (brief: string) => {
    try {
      await navigator.clipboard.writeText(brief);
      toast("Readiness brief copied to clipboard.", "ok");
    } catch {
      toast("Select the text directly to copy it.", "info");
    }
  };

  const latestReadinessBrief = useMemo(() => {
    if (activeSession?.readinessBrief) return activeSession.readinessBrief;
    return bestCompletedSession?.readinessBrief ?? null;
  }, [activeSession, bestCompletedSession]);

  const filteredMaterials = useMemo(() => {
    if (!hub) return [];
    return hub.materials.filter((m) => {
      if (readingFilter === "REQUIRED") return m.requiredForContact;
      if (readingFilter === "UNREAD") return !m.readByMe;
      return true;
    });
  }, [hub, readingFilter]);

  if (loading) return <HubSkeleton />;

  if (error || !hub) {
    return (
      <main className="min-h-[100dvh] max-w-5xl mx-auto px-4 sm:px-6 md:px-10 pt-28 pb-24 space-y-6">
        <a
          href="#/faculty"
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ink-soft)] hover:text-[var(--oxford)] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Faculty directory
        </a>
        <CleanEmptyState
          title="Could not load faculty profile"
          description={error || "This professor profile could not be found."}
          action={
            <PillButton variant="ghost" onClick={loadHub}>
              Try again
            </PillButton>
          }
        />
      </main>
    );
  }

  const gate = hub.gateStatus;
  const sp = hub.scholarlyProfile;
  const isOwnHub = session.signedIn && session.user?.id === hub.userId;
  const isRoleExempt =
    session.signedIn &&
    !isOwnHub &&
    (session.role === "Faculty" ||
      session.role === "Funder" ||
      session.role === "Rep" ||
      session.role === "Admin");
  const canSendDm = session.signedIn && !isOwnHub && (gate.dmUnlocked || isRoleExempt);

  const progressPct =
    gate.requiredCount === 0 || isRoleExempt || isOwnHub
      ? 100
      : Math.min(100, Math.round((gate.readCount / gate.requiredCount) * 100));

  const nextUnreadRequired =
    hub.materials.find((m) => m.requiredForContact && !m.readByMe) ?? null;

  const focusChips = [
    ...hub.materials.slice(0, 4).map((m) => m.title),
    ...hub.projects.slice(0, 2).map((p) => p.title),
  ];

  const activeProvider =
    activeSession?.provider ?? (hub.geminiConfigured ? "gemini" : "local-simulator");
  const isGeminiBadge = activeProvider === "gemini";

  const affiliationLine = formatAffiliationLine([
    sp?.academicTitle,
    hub.profile?.department ?? sp?.department,
    hub.institution ?? sp?.institution,
    hub.labs.length > 0 ? hub.labs.join(", ") : null,
  ]);

  const interests = (hub.profile?.researchInterests ?? "")
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);

  const websiteHref =
    hub.profile?.website || sp?.websiteUrl
      ? normalizeExternalUrl(hub.profile?.website || sp?.websiteUrl || "")
      : "";
  const linkedInHref =
    hub.profile?.linkedIn || sp?.linkedInUrl
      ? normalizeExternalUrl(hub.profile?.linkedIn || sp?.linkedInUrl || "")
      : "";
  const scholarHref = sp?.googleScholarUrl ? normalizeExternalUrl(sp.googleScholarUrl) : "";

  const publicationLines = (hub.profile?.publications ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const nextOtherUnread = selectedMaterial
    ? hub.materials.find(
        (m) => m.requiredForContact && !m.readByMe && m.id !== selectedMaterial.id
      ) ?? null
    : null;

  const selectedDoiInfo = selectedMaterial ? deriveDoiHref(selectedMaterial) : null;
  const selectedExternalHref = selectedMaterial?.externalUrl
    ? normalizeExternalUrl(selectedMaterial.externalUrl)
    : "";
  const isPaperOrPreprint =
    selectedMaterial?.materialType === "PAPER" || selectedMaterial?.materialType === "PREPRINT";
  const activeVerdict = selectedMaterial ? verdictMap[selectedMaterial.id] ?? null : null;
  const activeSynthesis = selectedMaterial ? synthesisMap[selectedMaterial.id] ?? null : null;
  const reviewWordCount = countWords(reviewText);

  return (
    <main className="min-h-[100dvh] max-w-5xl mx-auto px-4 sm:px-6 md:px-10 pt-24 md:pt-28 pb-28 space-y-8">
      {/* Back Navigation */}
      <div>
        <a
          href="#/faculty"
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ink-soft)] hover:text-[var(--oxford)] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Faculty directory
        </a>
      </div>

      {/* Own-Hub Banner when signed in as this PI */}
      {isOwnHub && (
        <div className="bezel-outer">
          <div className="bezel-inner surface-academic-aura px-5 py-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[var(--oxford)]">
                Viewing your public Faculty Hub
              </div>
              <p className="text-sm text-[var(--ink-soft)]">
                Prospective students access your DOI links and shared abstracts ({gate.requiredCount} required), submit AI-verified paper reviews, and complete Viva simulations below.
              </p>
            </div>
            <div className="shrink-0">
              <PillLink href="#/researcher" variant="accent">
                Edit in Researcher Portal
              </PillLink>
            </div>
          </div>
        </div>
      )}

      {/* Clean Profile Header */}
      <header className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start gap-5">
          <div
            aria-hidden="true"
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl font-mono text-lg font-bold tracking-tight"
            style={{
              background: "color-mix(in srgb, var(--oxford) 10%, var(--paper-raised))",
              color: "var(--oxford)",
              boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--oxford) 18%, transparent)",
            }}
          >
            {getAcademicInitials(hub.fullName)}
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <h1 className="editorial-display text-3xl sm:text-4xl text-[var(--ink)]">
                {hub.fullName}
              </h1>
              {affiliationLine && (
                <p className="mt-1.5 text-sm sm:text-base text-[var(--ink-soft)]">
                  {affiliationLine}
                </p>
              )}
            </div>

            {/* Scholarly Credentials Strip */}
            {(sp?.acceptingStudents ||
              sp?.orcidId ||
              sp?.hIndex != null ||
              sp?.citationsCount != null ||
              sp?.officeHours ||
              scholarHref) && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {sp?.acceptingStudents && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--moss)_30%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_10%,var(--paper-raised))] px-3 py-1 text-xs font-semibold text-[var(--moss)]">
                    <UserCheck className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
                    <span>
                      Accepting students{sp.intakeNote ? ` · ${sp.intakeNote}` : ""}
                    </span>
                  </span>
                )}

                {sp?.orcidId && <OrcidBadge orcid={sp.orcidId} />}

                {sp?.hIndex != null && (
                  <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--ink)] tabular-nums">
                    h-index {sp.hIndex}
                  </span>
                )}

                {sp?.citationsCount != null && (
                  <span className="rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--ink-soft)] tabular-nums">
                    {sp.citationsCount.toLocaleString()} citations
                  </span>
                )}

                {sp?.officeHours && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2.5 py-1 font-mono text-[11.5px] text-[var(--ink-soft)]">
                    <Clock className="h-3 w-3 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                    {sp.officeHours}
                  </span>
                )}
              </div>
            )}

            {(hub.profile?.bio || sp?.bio) && (
              <p className="max-w-[65ch] text-sm sm:text-[0.98rem] leading-relaxed text-[var(--ink-soft)]">
                {hub.profile?.bio || sp?.bio}
              </p>
            )}

            {/* Interests + External Links */}
            {(interests.length > 0 || websiteHref || scholarHref || linkedInHref) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {interests.map((topic) => (
                  <span
                    key={topic}
                    className="rounded-full bg-[var(--paper-deep)] px-3 py-1 text-xs font-medium text-[var(--ink-soft)]"
                  >
                    {topic}
                  </span>
                ))}

                {(scholarHref || websiteHref || linkedInHref) && (
                  <div className="flex flex-wrap items-center gap-4 ml-auto">
                    {scholarHref && (
                      <a
                        href={scholarHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[var(--oxford)] hover:underline whitespace-nowrap"
                      >
                        Google Scholar
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </a>
                    )}
                    {websiteHref && (
                      <a
                        href={websiteHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[var(--oxford)] hover:underline whitespace-nowrap"
                      >
                        Lab website
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </a>
                    )}
                    {linkedInHref && (
                      <a
                        href={linkedInHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[var(--oxford)] hover:underline whitespace-nowrap"
                      >
                        LinkedIn
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Unified Role-Aware Gate Status & Merit Priority Banner */}
        {!isOwnHub && (
          <BezelCard innerClassName="px-5 py-4 sm:px-6 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-2">
                {isRoleExempt ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className="inline-flex items-center gap-1.5 text-sm font-semibold"
                      style={{ color: "var(--moss)" }}
                    >
                      <Unlock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      Direct messaging open ({session.role} account)
                    </span>
                    <span className="text-xs text-[var(--ink-soft)]">
                      {gate.requiredCount > 0
                        ? `Prerequisite review gate applies to student enquiries (${hub.materials.length} lab works listed below).`
                        : "Colleagues, grantmakers, and university representatives can message directly."}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {gate.dmUnlocked ? (
                        <span
                          className="inline-flex items-center gap-1.5 text-sm font-semibold"
                          style={{ color: "var(--moss)" }}
                        >
                          <Unlock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          {gate.requiredCount === 0
                            ? "Direct messaging is open"
                            : `${gate.readCount} of ${gate.requiredCount} required works verified`}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)]">
                          <BookOpen className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                          {gate.readCount} of {gate.requiredCount} required works verified
                        </span>
                      )}
                      <span className="text-xs text-[var(--ink-faint)]">
                        {gate.dmUnlocked
                          ? "Ready to message"
                          : "Verify required paper reviews to unlock direct messaging"}
                      </span>
                    </div>

                    <div
                      className="h-1.5 w-full max-w-md rounded-full bg-[var(--paper-deep)] overflow-hidden"
                      role="progressbar"
                      aria-valuenow={progressPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Required readings progress"
                    >
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${progressPct}%`,
                          background: gate.dmUnlocked ? "var(--moss)" : "var(--oxford)",
                          transitionTimingFunction: "var(--ease-fluid)",
                        }}
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="shrink-0">
                {!canSendDm && nextUnreadRequired ? (
                  <PillButton
                    variant="accent"
                    onClick={() => openMaterialReader(nextUnreadRequired)}
                  >
                    Review next paper
                  </PillButton>
                ) : (
                  <PillButton variant="accent" onClick={() => selectTab("message")}>
                    Message professor
                  </PillButton>
                )}
              </div>
            </div>

            {/* Merit Priority Callout for Learners */}
            {!isRoleExempt && (
              <div className="flex items-start gap-2.5 border-t border-[var(--rule)] pt-3 text-xs leading-relaxed text-[var(--ink-soft)]">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--oxford)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  Completing both verified paper reviews and a scored AI Viva earns a private preparation dossier visible exclusively to this professor, prioritizing your inquiry in their inbox.
                </span>
              </div>
            )}
          </BezelCard>
        )}
      </header>

      {/* Scrollable Pill Tab Switcher */}
      <ScrollableTabRow ariaLabel="Faculty hub sections">
        <div
          role="tablist"
          aria-label="Faculty hub workspace"
          className="inline-flex items-center gap-1 rounded-full bg-[var(--paper-deep)] p-1.5 ring-1 ring-[var(--rule)]"
        >
          {(
            [
              {
                k: "readings" as const,
                label: "Required readings",
                icon: BookOpen,
                badge:
                  isOwnHub || isRoleExempt
                    ? `${hub.materials.length}`
                    : gate.requiredCount > 0
                    ? `${gate.readCount}/${gate.requiredCount}`
                    : `${hub.materials.length}`,
              },
              {
                k: "message" as const,
                label: "Direct message",
                icon: isOwnHub ? MessageSquare : canSendDm ? MessageSquare : Lock,
                badge: isOwnHub ? "Inbox" : canSendDm ? "Open" : "Locked",
              },
              {
                k: "interview" as const,
                label: "AI Viva interview",
                icon: Award,
                badge:
                  bestCompletedSession?.overallScore != null
                    ? `${bestCompletedSession.overallScore}/100`
                    : null,
              },
            ] as const
          ).map((item) => {
            const active = tab === item.k;
            const Icon = item.icon;
            return (
              <button
                key={item.k}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(item.k)}
                className={`inline-flex items-center gap-2 rounded-full px-4 sm:px-5 py-2.5 text-sm font-semibold whitespace-nowrap transition-all duration-300 active:scale-[0.98] ${
                  active
                    ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] shadow-xs"
                    : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                <span>{item.label}</span>
                {item.badge && (
                  <span className="rounded-full bg-[var(--paper-deep)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-soft)] tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </ScrollableTabRow>

      {/* TAB 1: REQUIRED READINGS (DOI + Abstract Only + Review Verification + Agent 1A) */}
      {tab === "readings" && (
        <section role="tabpanel" aria-label="Required readings" className="space-y-5">
          {hub.materials.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[var(--ink-soft)]">
                {hub.materials.length} {hub.materials.length === 1 ? "work" : "works"} curated by{" "}
                {hub.fullName} · Shared via official DOIs &amp; abstracts
              </p>

              <div
                role="group"
                aria-label="Filter readings"
                className="inline-flex items-center rounded-full bg-[var(--paper-deep)] p-1 ring-1 ring-[var(--rule)]"
              >
                {(
                  [
                    { k: "ALL", label: "All" },
                    { k: "REQUIRED", label: "Required" },
                    { k: "UNREAD", label: "Unverified" },
                  ] as const
                ).map((f) => {
                  const active = readingFilter === f.k;
                  return (
                    <button
                      key={f.k}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setReadingFilter(f.k)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-all duration-300 ${
                        active
                          ? "bg-[var(--paper-elevated)] text-[var(--ink)] ring-1 ring-[var(--rule-strong)] shadow-2xs"
                          : "text-[var(--ink-soft)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {filteredMaterials.length === 0 ? (
            <CleanEmptyState
              title={
                hub.materials.length === 0
                  ? "No uploaded works yet"
                  : "No readings match this filter"
              }
              description={
                hub.materials.length === 0
                  ? `${hub.fullName} has not added prerequisite readings yet. You can reach out directly or rehearse an AI Viva.`
                  : "Switch back to all readings to see the complete bibliography."
              }
              action={
                readingFilter !== "ALL" ? (
                  <PillButton variant="ghost" onClick={() => setReadingFilter("ALL")}>
                    Show all readings
                  </PillButton>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-4">
              {filteredMaterials.map((m) => {
                const readers = Number(m.readerCount ?? 0);
                const doiInfo = deriveDoiHref(m);
                const metaParts = [
                  formatMaterialType(m.materialType),
                  m.venue,
                  m.publicationYear ? String(m.publicationYear) : null,
                  `${m.estimatedReadMinutes} min review`,
                ].filter(Boolean);

                return (
                  <article key={m.id}>
                    <BezelCard innerClassName="p-5 sm:p-6 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5">
                        <div className="min-w-0 flex-1 space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {m.myReviewVerified || m.readByMe ? (
                              <span
                                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                                style={{
                                  background: "color-mix(in srgb, var(--moss) 12%, transparent)",
                                  color: "var(--moss)",
                                }}
                              >
                                <CheckCircle2
                                  className="h-3.5 w-3.5"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                {m.myReviewVerified
                                  ? `Verified Review${
                                      m.myComprehensionScore != null
                                        ? ` (${m.myComprehensionScore}/100)`
                                        : ""
                                    }`
                                  : "Completed"}
                              </span>
                            ) : m.requiredForContact ? (
                              <span
                                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                                style={{
                                  background: "color-mix(in srgb, var(--oxford) 11%, transparent)",
                                  color: "var(--oxford)",
                                }}
                              >
                                <Lock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                                Required Review
                              </span>
                            ) : (
                              <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-soft)]">
                                Optional
                              </span>
                            )}

                            {doiInfo && (
                              <a
                                href={doiInfo.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--oxford)_30%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_8%,var(--paper-raised))] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)] hover:underline"
                              >
                                <span>DOI: {doiInfo.doi}</span>
                                <ExternalLink
                                  className="h-3 w-3 shrink-0"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              </a>
                            )}

                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper-deep)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-soft)] tabular-nums">
                              <Users className="h-3 w-3 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                              {readers} verified
                            </span>

                            <span className="text-xs text-[var(--ink-faint)]">
                              {metaParts.join(" · ")}
                            </span>
                          </div>

                          <h2 className="serif text-lg sm:text-xl font-medium tracking-tight text-[var(--ink)] leading-snug">
                            <button
                              type="button"
                              onClick={() => openMaterialReader(m)}
                              className="text-left hover:text-[var(--oxford)] transition-colors"
                            >
                              {m.title}
                            </button>
                          </h2>

                          <p className="max-w-[68ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                            {m.summary}
                          </p>

                          {m.sectionOutline && m.sectionOutline.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span className="text-[11px] font-semibold text-[var(--ink-faint)]">
                                Sections:
                              </span>
                              {m.sectionOutline.slice(0, 5).map((sec) => (
                                <span
                                  key={sec}
                                  className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]"
                                >
                                  {sec}
                                </span>
                              ))}
                              {m.sectionOutline.length > 5 && (
                                <span className="font-mono text-[11px] text-[var(--ink-faint)]">
                                  +{m.sectionOutline.length - 5} more
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap sm:flex-col sm:items-end gap-2 shrink-0">
                          <PillButton
                            variant={m.readByMe ? "ghost" : "primary"}
                            withIcon={!m.readByMe}
                            onClick={() => openMaterialReader(m)}
                          >
                            {m.readByMe
                              ? "Inspect review"
                              : m.materialType === "PAPER" || m.materialType === "PREPRINT"
                              ? "Read DOI & verify review"
                              : "Open guide"}
                          </PillButton>

                          <button
                            type="button"
                            onClick={() => {
                              openMaterialReader(m);
                              if (!synthesisMap[m.id]) {
                                void handleSynthesizePaper(m);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3 py-1.5 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)] transition-colors"
                          >
                            <Microscope className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Synthesize Methodology &amp; Viva Prep</span>
                          </button>
                        </div>
                      </div>
                    </BezelCard>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: DIRECT MESSAGE */}
      {tab === "message" && (
        <section role="tabpanel" aria-label="Direct message">
          {!session.signedIn ? (
            <CleanEmptyState
              title={`Sign in to message ${hub.fullName}`}
              description="Verify paper reviews, rehearse AI Viva interviews, and send grounded inquiries directly from your account."
              action={
                <PillLink
                  href={`#/login?next=${encodeURIComponent(`/faculty/${facultyId}?tab=message`)}`}
                  variant="accent"
                >
                  Sign in to continue
                </PillLink>
              }
            />
          ) : isOwnHub ? (
            <CleanEmptyState
              title="This is your public Faculty Hub"
              description="Student enquiries and colleague messages arrive in your Researcher Inbox alongside each candidate's private priority evaluation dossier."
              action={
                <div className="flex flex-wrap justify-center gap-3">
                  <PillLink href="#/messages" variant="accent">
                    Open Priority Inbox
                  </PillLink>
                  <PillLink href="#/researcher?tab=works" variant="ghost">
                    Manage Reading Gate
                  </PillLink>
                </div>
              }
            />
          ) : !canSendDm ? (
            <BezelCard innerClassName="px-6 py-10 sm:px-10 sm:py-12 text-center">
              <div
                aria-hidden="true"
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl"
                style={{
                  background: "color-mix(in srgb, var(--oxford) 10%, var(--paper))",
                  color: "var(--oxford)",
                }}
              >
                <Lock className="h-5 w-5" strokeWidth={1.75} />
              </div>

              <h2 className="mt-4 text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink)]">
                Verify required paper reviews to unlock messaging
              </h2>
              <p className="mx-auto mt-2 max-w-[52ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                Submit verified methodological reviews for the remaining{" "}
                {gate.missingMaterials.length}{" "}
                {gate.missingMaterials.length === 1 ? "work" : "works"} below ({gate.readCount} of{" "}
                {gate.requiredCount} completed) to open direct messaging with {hub.fullName}.
              </p>

              <div className="mx-auto mt-7 max-w-lg space-y-2.5 text-left">
                {gate.missingMaterials.map((missing) => {
                  const fullMat = hub.materials.find((m) => m.id === missing.id);
                  return (
                    <button
                      key={missing.id}
                      type="button"
                      onClick={() => {
                        if (fullMat) openMaterialReader(fullMat);
                        else selectTab("readings");
                      }}
                      className="group w-full flex items-center justify-between gap-4 rounded-2xl bg-[var(--paper)] px-4 py-3.5 text-left ring-1 ring-[var(--rule-strong)] hover:ring-[var(--oxford)] transition-all duration-300 active:scale-[0.99]"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--oxford)]">
                          {formatMaterialType(missing.materialType)}
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-[var(--ink)] group-hover:text-[var(--oxford)] transition-colors">
                          {missing.title}
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--ink-soft)] group-hover:text-[var(--oxford)]">
                        Verify review
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </BezelCard>
          ) : (
            <BezelCard innerClassName="p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--rule)]">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">
                    Message {hub.fullName}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ink-soft)]">
                    Reference specific methodological findings or empirical questions from their works.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {session.role === "Learner" && (
                    <button
                      type="button"
                      disabled={draftingOutreach}
                      onClick={() => void handleDraftGroundedInquiry()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--oxford)_34%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_8%,var(--paper))] px-3.5 py-2 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--oxford)] disabled:opacity-60 transition-colors"
                    >
                      <FileCheck2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>
                        {draftingOutreach
                          ? "Drafting from reviews..."
                          : "Draft Grounded Inquiry from My Reviews"}
                      </span>
                    </button>
                  )}
                  <a
                    href="#/messages"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--oxford)] hover:underline whitespace-nowrap"
                  >
                    Open inbox
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                </div>
              </div>

              {isRoleExempt && !gate.dmUnlocked && (
                <div className="rounded-2xl bg-[var(--paper)] px-4 py-3 text-xs text-[var(--ink-soft)] ring-1 ring-[var(--rule)]">
                  Signed in as <strong className="text-[var(--ink)]">{session.role}</strong>. Prerequisite review gates apply to student enquiries; direct correspondence is open for your role.
                </div>
              )}

              {outreachCopilot && (
                <div className="rounded-2xl border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_6%,var(--paper))] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[var(--oxford)]">
                      Correspondence Copilot · {outreachCopilot.headlineSummary}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (outreachCopilot.suggestedSubject) {
                          setDmSubject(outreachCopilot.suggestedSubject);
                        }
                        setDmBody(outreachCopilot.draftedMessage);
                        toast("Inserted grounded draft into composer.", "ok");
                      }}
                      className="rounded-full bg-[var(--paper-raised)] px-3 py-1 text-xs font-semibold text-[var(--oxford)] ring-1 ring-[var(--rule-strong)] hover:ring-[var(--oxford)]"
                    >
                      Use drafted message
                    </button>
                  </div>
                  {outreachCopilot.talkingPoints.length > 0 && (
                    <ul className="space-y-1 text-xs text-[var(--ink-soft)]">
                      {outreachCopilot.talkingPoints.map((pt, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--oxford)]" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Attach Verified Readiness Scorecard Toggle */}
              {bestCompletedSession && (
                <div
                  className="rounded-2xl p-4 space-y-3"
                  style={{
                    background: "color-mix(in srgb, var(--oxford) 7%, var(--paper))",
                    boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--oxford) 22%, transparent)",
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <label className="flex items-start gap-3 cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={attachScorecard}
                        onChange={(e) => setAttachScorecard(e.target.checked)}
                        className="mt-1 h-4 w-4 rounded accent-[var(--oxford)]"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--ink)]">
                            Attach Verified Viva Scorecard
                          </span>
                          <span className="rounded-full bg-[var(--paper-raised)] px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--oxford)] tabular-nums ring-1 ring-[var(--rule)]">
                            {bestCompletedSession.overallScore ?? 0}/100
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                          Shares your verified paper review record and AI Viva rubric privately with {hub.fullName}.
                        </p>
                      </div>
                    </label>

                    {latestReadinessBrief && (
                      <PillButton
                        variant="ghost"
                        withIcon={false}
                        onClick={() => void copyBriefToMessage(latestReadinessBrief)}
                        className="!py-1.5 !px-3 !text-xs shrink-0"
                      >
                        Insert brief text
                      </PillButton>
                    )}
                  </div>
                </div>
              )}

              {sentConversation && (
                <div
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3.5"
                  style={{
                    background: "color-mix(in srgb, var(--moss) 10%, var(--paper))",
                    boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--moss) 25%, transparent)",
                  }}
                >
                  <div className="flex items-center gap-2 text-sm text-[var(--ink)]">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0"
                      style={{ color: "var(--moss)" }}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>
                      Your message to <strong>{hub.fullName}</strong> has been sent.
                    </span>
                  </div>
                  <PillLink href={`#/messages/${sentConversation.id}`} variant="primary">
                    View thread
                  </PillLink>
                </div>
              )}

              {/* Grounded Paper Citation Chips */}
              {hub.materials.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-[var(--ink-faint)]">
                    Cite a paper in your message:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {hub.materials.slice(0, 4).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setDmBody((prev) =>
                            prev
                              ? `${prev}${prev.endsWith(" ") || prev.endsWith("\n") ? "" : " "}"${
                                  m.title
                                }" (${m.publicationYear ?? "recent"}) `
                              : `Regarding "${m.title}" (${m.publicationYear ?? "recent"}): `
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 py-1 text-xs font-medium text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--oxford)] transition-colors"
                      >
                        <BookOpen className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate max-w-[220px]">{m.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-5">
                <div className="space-y-2">
                  <label htmlFor="hub-dm-subject" className="block text-sm font-medium text-[var(--ink)]">
                    Subject
                  </label>
                  <input
                    id="hub-dm-subject"
                    value={dmSubject}
                    onChange={(e) => setDmSubject(e.target.value)}
                    placeholder={`Research inquiry for ${hub.fullName}`}
                    disabled={dmSending}
                    className="w-full rounded-xl bg-[var(--paper)] px-4 py-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:ring-2 focus:ring-[var(--oxford)] outline-none transition-shadow duration-300"
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="hub-dm-body" className="block text-sm font-medium text-[var(--ink)]">
                    Message
                  </label>
                  <textarea
                    id="hub-dm-body"
                    rows={7}
                    value={dmBody}
                    onChange={(e) => setDmBody(e.target.value)}
                    placeholder={`Mention a specific method, empirical result, or question from ${hub.fullName}'s readings...`}
                    disabled={dmSending}
                    className="w-full resize-y rounded-xl bg-[var(--paper)] px-4 py-3 text-sm leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:ring-2 focus:ring-[var(--oxford)] outline-none transition-shadow duration-300"
                  />
                  {dmError && (
                    <p role="alert" className="text-xs font-medium" style={{ color: "var(--oxblood)" }}>
                      {dmError}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => selectTab("interview")}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-soft)] hover:text-[var(--oxford)] transition-colors"
                  >
                    <Award className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    Rehearse in AI Viva first
                  </button>

                  <PillButton
                    variant="accent"
                    withIcon={false}
                    onClick={handleSendDirectMessage}
                    disabled={dmSending || !dmSubject.trim() || !dmBody.trim()}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      {dmSending ? "Sending..." : "Send message"}
                    </span>
                  </PillButton>
                </div>
              </div>
            </BezelCard>
          )}
        </section>
      )}

      {/* TAB 3: AI VIVA INTERVIEW */}
      {tab === "interview" && (
        <section role="tabpanel" aria-label="AI Viva interview">
          <BezelCard innerClassName="p-0 overflow-hidden">
            {/* Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[var(--rule)]">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-semibold text-[var(--ink)] truncate">
                  {activeSession?.topicFocus
                    ? activeSession.topicFocus
                    : `Academic Viva with ${hub.fullName}`}
                </h2>
                {activeSession?.status === "ACTIVE" && (
                  <p className="font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                    {activeSession.turns.filter((t) => t.speaker === "CANDIDATE").length}{" "}
                    {activeSession.turns.filter((t) => t.speaker === "CANDIDATE").length === 1
                      ? "response"
                      : "responses"}{" "}
                    sent
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap"
                  style={
                    isGeminiBadge
                      ? {
                          background: "color-mix(in srgb, var(--oxford) 11%, transparent)",
                          color: "var(--oxford)",
                        }
                      : {
                          background: "var(--paper-deep)",
                          color: "var(--ink-soft)",
                        }
                  }
                >
                  <Cpu className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {isGeminiBadge ? "Gemini Academic Viva" : "Structured Viva Mode"}
                </span>

                {activeSession?.status === "ACTIVE" && (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveSession(null)}
                      className="rounded-full px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)] transition-colors whitespace-nowrap"
                    >
                      All sessions
                    </button>
                    <PillButton
                      variant="accent"
                      withIcon={false}
                      onClick={handleFinishInterview}
                      disabled={finishing || interviewBusy}
                      className="!py-2 !px-4 !text-xs"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Award className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        {finishing ? "Scoring..." : "Finish and score"}
                      </span>
                    </PillButton>
                  </>
                )}
              </div>
            </div>

            {!session.signedIn ? (
              <div className="px-6 py-12 text-center space-y-4">
                <h3 className="text-lg font-semibold text-[var(--ink)]">
                  Sign in to start an Academic Viva
                </h3>
                <p className="mx-auto max-w-[50ch] text-sm text-[var(--ink-soft)] leading-relaxed">
                  Answer paper-specific methodological questions grounded in {hub.fullName}&apos;s works and earn a scored Viva dossier.
                </p>
                <div className="pt-2">
                  <PillLink
                    href={`#/login?next=${encodeURIComponent(
                      `/faculty/${facultyId}?tab=interview`
                    )}`}
                    variant="accent"
                  >
                    Sign in to practice
                  </PillLink>
                </div>
              </div>
            ) : !activeSession ? (
              <div className="px-6 sm:px-10 py-8 sm:py-10 space-y-8 max-w-3xl mx-auto">
                <div className="space-y-2">
                  <h3 className="text-xl font-bold tracking-tight text-[var(--ink)]">
                    Complete a scored AI Viva before reaching out
                  </h3>
                  <p className="text-sm leading-relaxed text-[var(--ink-soft)]">
                    Discuss methodology, experimental assumptions, and lab alignment across{" "}
                    {hub.fullName}&apos;s {hub.materials.length} curated{" "}
                    {hub.materials.length === 1 ? "work" : "works"}. Combining verified paper reviews with a scored Viva qualifies your inquiry for private faculty inbox priority.
                  </p>
                </div>

                {focusChips.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="text-xs font-medium text-[var(--ink-soft)]">
                      Ground session in a specific paper or lab project (optional)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {focusChips.map((chip) => {
                        const selected = topicFocus === chip;
                        return (
                          <button
                            key={chip}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setTopicFocus(selected ? "" : chip)}
                            className={`rounded-full px-3.5 py-1.5 text-xs font-medium text-left transition-all duration-300 active:scale-[0.98] ${
                              selected
                                ? "bg-[var(--oxford)] text-white"
                                : "bg-[var(--paper)] text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)] hover:text-[var(--ink)]"
                            }`}
                          >
                            {chip.length > 54 ? `${chip.slice(0, 54)}...` : chip}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <label htmlFor="interview-topic" className="block text-sm font-medium text-[var(--ink)]">
                    Custom topic focus (optional)
                  </label>
                  <input
                    id="interview-topic"
                    value={topicFocus}
                    onChange={(e) => setTopicFocus(e.target.value)}
                    placeholder="e.g. Uncertainty calibration under distribution shift"
                    className="w-full rounded-xl bg-[var(--paper)] px-4 py-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:ring-2 focus:ring-[var(--oxford)] outline-none transition-shadow duration-300"
                  />
                </div>

                <div>
                  <PillButton
                    variant="accent"
                    onClick={handleStartInterview}
                    disabled={interviewBusy}
                  >
                    {interviewBusy ? "Starting session..." : "Start AI Viva session"}
                  </PillButton>
                </div>

                {pastSessions.length > 0 && (
                  <div className="pt-6 border-t border-[var(--rule)] space-y-3">
                    <h4 className="text-sm font-semibold text-[var(--ink)]">
                      Past Viva sessions ({pastSessions.length})
                    </h4>
                    <ul className="space-y-2.5">
                      {pastSessions.map((s) => (
                        <li
                          key={s.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--paper)] px-4 py-3.5 ring-1 ring-[var(--rule)]"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span
                                className="font-semibold"
                                style={{
                                  color: s.status === "COMPLETED" ? "var(--moss)" : "var(--oxford)",
                                }}
                              >
                                {s.status === "COMPLETED" ? "Completed" : "In progress"}
                              </span>
                              {s.overallScore != null && (
                                <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">
                                  · {s.overallScore}/100
                                </span>
                              )}
                              {s.createdAt && (
                                <span className="font-mono text-[var(--ink-faint)] tabular-nums">
                                  · {fmtDate(s.createdAt)}
                                </span>
                              )}
                            </div>
                            <div className="truncate text-sm font-medium text-[var(--ink)]">
                              {s.topicFocus || "General research screening"}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setActiveSession(s);
                              setShowTranscriptOnScorecard(false);
                            }}
                            className="inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] ring-1 ring-[var(--rule-strong)] hover:bg-[var(--paper-deep)] transition-colors whitespace-nowrap"
                          >
                            {s.status === "ACTIVE" ? "Resume" : "View scorecard"}
                            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : activeSession.status === "ACTIVE" ? (
              <div className="flex flex-col">
                <div
                  ref={chatScrollRef}
                  className="max-h-[54vh] min-h-[320px] overflow-y-auto ledger-scroll bg-[var(--paper)] px-5 sm:px-8 py-6 space-y-5"
                >
                  {activeSession.turns.map((turn) => {
                    const isCandidate = turn.speaker === "CANDIDATE";
                    return (
                      <div
                        key={turn.id}
                        className={`flex flex-col ${isCandidate ? "items-end" : "items-start"}`}
                      >
                        <span className="mb-1.5 px-1 text-xs font-medium text-[var(--ink-faint)]">
                          {isCandidate ? "You" : hub.fullName}
                        </span>
                        <div
                          className={`max-w-[85%] sm:max-w-[78%] rounded-2xl px-4 sm:px-5 py-3.5 text-sm leading-relaxed whitespace-pre-line ${
                            isCandidate
                              ? "rounded-tr-sm bg-[var(--oxford)] text-white"
                              : "rounded-tl-sm bg-[var(--paper-raised)] text-[var(--ink)] ring-1 ring-[var(--rule)]"
                          }`}
                        >
                          {turn.message}
                        </div>
                      </div>
                    );
                  })}

                  {interviewBusy && (
                    <div className="flex flex-col items-start">
                      <span className="mb-1.5 px-1 text-xs font-medium text-[var(--ink-faint)]">
                        {hub.fullName}
                      </span>
                      <div className="rounded-2xl rounded-tl-sm bg-[var(--paper-raised)] px-5 py-3.5 text-sm text-[var(--ink-soft)] ring-1 ring-[var(--rule)] animate-pulse">
                        Reviewing your response...
                      </div>
                    </div>
                  )}
                </div>

                <div className="sticky bottom-0 border-t border-[var(--rule)] bg-[var(--paper-raised)] p-4 sm:p-5 space-y-2.5">
                  {hub.materials.length > 0 && (
                    <ScrollableTabRow ariaLabel="Grounded paper reference chips">
                      {hub.materials.slice(0, 4).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setInterviewInput((prev) =>
                              prev
                                ? `${prev}${prev.endsWith(" ") ? "" : " "}In "${m.title}", `
                                : `In "${m.title}", `
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-soft)] hover:border-[var(--oxford)] hover:text-[var(--oxford)] transition-colors"
                        >
                          <BookOpen className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          <span>
                            Cite: {m.title.length > 34 ? `${m.title.slice(0, 34)}...` : m.title}
                          </span>
                        </button>
                      ))}
                    </ScrollableTabRow>
                  )}

                  <div className="flex items-end gap-3 rounded-2xl bg-[var(--paper)] p-2.5 pl-4 ring-1 ring-[var(--rule-strong)] focus-within:ring-2 focus-within:ring-[var(--oxford)] transition-shadow duration-300">
                    <textarea
                      rows={2}
                      value={interviewInput}
                      onChange={(e) => setInterviewInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !isCoarsePointerDevice()) {
                          e.preventDefault();
                          void handleInterviewReply();
                        }
                      }}
                      disabled={interviewBusy || finishing}
                      aria-label="Your interview response"
                      placeholder="Write your response referencing methods or findings from the papers..."
                      className="w-full resize-none bg-transparent py-1.5 text-sm leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-faint)] outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleInterviewReply}
                      disabled={interviewBusy || finishing || !interviewInput.trim()}
                      aria-label="Send response"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--oxford)] text-white hover:opacity-90 disabled:opacity-40 transition-all duration-300 active:scale-[0.96]"
                    >
                      <Send className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>
                  <p className="px-1 text-xs text-[var(--ink-faint)]">
                    Tip: 2 to 4 grounded turns produce the clearest rubric score. Desktop: Enter sends, Shift+Enter adds a newline.
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-bold tracking-tight text-[var(--ink)]">
                      Viva scorecard
                    </h3>
                    {activeSession.completedAt && (
                      <p className="mt-0.5 font-mono text-xs text-[var(--ink-faint)] tabular-nums">
                        Completed {fmtDate(activeSession.completedAt)}
                      </p>
                    )}
                  </div>

                  <PillButton
                    variant="ghost"
                    onClick={() => {
                      setActiveSession(null);
                      setShowTranscriptOnScorecard(false);
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      New Viva session
                    </span>
                  </PillButton>
                </div>

                {/* Score Overview */}
                <div className="rounded-2xl bg-[var(--paper)] p-5 sm:p-6 ring-1 ring-[var(--rule)] space-y-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-4 pb-4 border-b border-[var(--rule)]">
                    <div>
                      <div className="text-xs font-medium text-[var(--ink-soft)]">
                        Overall Viva score
                      </div>
                      <div className="mt-0.5 text-sm text-[var(--ink-faint)]">
                        Evaluated against {hub.fullName}&apos;s curated works
                      </div>
                    </div>
                    <div
                      className="font-mono text-4xl font-bold tabular-nums tracking-tight"
                      style={{ color: scoreColor(activeSession.overallScore ?? 0) }}
                    >
                      {activeSession.overallScore ?? 0}
                      <span className="text-sm font-medium text-[var(--ink-faint)]"> / 100</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      { label: "Overall readiness", value: activeSession.overallScore ?? 0 },
                      { label: "Literature mastery", value: activeSession.literatureScore ?? 0 },
                      { label: "Technical depth", value: activeSession.technicalScore ?? 0 },
                      { label: "Lab alignment", value: activeSession.alignmentScore ?? 0 },
                    ].map((metric) => (
                      <div key={metric.label} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[var(--ink-soft)]">{metric.label}</span>
                          <span
                            className="font-mono font-semibold tabular-nums"
                            style={{ color: scoreColor(metric.value) }}
                          >
                            {metric.value}/100
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[var(--paper-deep)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.max(0, Math.min(100, metric.value))}%`,
                              background: scoreColor(metric.value),
                              transitionTimingFunction: "var(--ease-fluid)",
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {activeSession.feedbackSummary && (
                  <div className="rounded-2xl bg-[var(--paper)] p-5 space-y-2 ring-1 ring-[var(--rule)]">
                    <h4 className="text-sm font-semibold text-[var(--ink)]">Coaching summary</h4>
                    <p className="max-w-[68ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                      {activeSession.feedbackSummary}
                    </p>
                  </div>
                )}

                {activeSession.readinessBrief && (
                  <div className="rounded-2xl bg-[var(--paper)] p-5 sm:p-6 ring-1 ring-[var(--rule)] space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-[var(--ink)]">
                        Outreach readiness brief
                      </h4>
                      <button
                        type="button"
                        onClick={() => void copyBriefOnly(activeSession.readinessBrief!)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--oxford)] transition-colors"
                      >
                        <Clipboard className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        Copy text
                      </button>
                    </div>

                    <blockquote className="rounded-xl bg-[var(--paper-raised)] p-4 text-sm leading-relaxed text-[var(--ink)] whitespace-pre-line ring-1 ring-[var(--rule)]">
                      {activeSession.readinessBrief}
                    </blockquote>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <PillButton
                        variant="accent"
                        onClick={() => void copyBriefToMessage(activeSession.readinessBrief!)}
                      >
                        Attach scorecard &amp; draft message
                      </PillButton>

                      <button
                        type="button"
                        onClick={() => setShowTranscriptOnScorecard((v) => !v)}
                        className="text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--oxford)] transition-colors"
                      >
                        {showTranscriptOnScorecard
                          ? "Hide transcript"
                          : `Review transcript (${activeSession.turns.length} turns)`}
                      </button>
                    </div>
                  </div>
                )}

                {showTranscriptOnScorecard && (
                  <div className="rounded-2xl bg-[var(--paper)] p-5 ring-1 ring-[var(--rule)] space-y-4">
                    {activeSession.turns.map((turn) => (
                      <div
                        key={turn.id}
                        className="space-y-1 pb-3 border-b border-[var(--rule)] last:border-b-0 last:pb-0"
                      >
                        <div className="text-xs font-semibold text-[var(--ink-soft)]">
                          {turn.speaker === "CANDIDATE" ? "You" : hub.fullName}
                        </div>
                        <p className="text-sm leading-relaxed text-[var(--ink)] whitespace-pre-line">
                          {turn.message}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </BezelCard>
        </section>
      )}

      {/* Selected Publications */}
      {publicationLines.length > 0 && (
        <section aria-label="Selected publications" className="pt-2 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
            <FileText className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
            <span>Selected publications ({publicationLines.length})</span>
          </div>
          <BezelCard innerClassName="p-5 sm:p-6">
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-[var(--ink-soft)] marker:font-mono marker:text-xs marker:font-semibold marker:text-[var(--oxford)]">
              {publicationLines.map((pub, idx) => (
                <li key={idx} className="text-[var(--ink)]">
                  {pub}
                </li>
              ))}
            </ol>
          </BezelCard>
        </section>
      )}

      {/* Active Research Projects Section */}
      {hub.projects.length > 0 && (
        <section aria-label="Active research projects" className="pt-2 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
            <FlaskConical className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
            <span>Active research projects ({hub.projects.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {hub.projects.map((p) => {
              const details = formatAffiliationLine([
                p.lab,
                p.field,
                p.openings != null ? `${p.openings} open` : null,
              ]);
              return (
                <BezelCard key={p.id} interactive innerClassName="p-5">
                  <a
                    href={`#/research/${p.id}`}
                    className="group flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                        RX-{String(p.id).padStart(4, "0")}
                      </div>
                      <h3 className="text-base font-semibold text-[var(--ink)] group-hover:text-[var(--oxford)] transition-colors leading-snug">
                        {p.title}
                      </h3>
                      {details && (
                        <p className="text-xs text-[var(--ink-soft)] truncate">{details}</p>
                      )}
                    </div>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 text-[var(--ink-faint)] group-hover:text-[var(--oxford)] transition-colors mt-0.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </a>
                </BezelCard>
              );
            })}
          </div>
        </section>
      )}

      {/* Linked PI Funding Campaigns */}
      {piCampaigns.length > 0 && (
        <section aria-label="Lab funding campaigns" className="pt-2 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
            <Coins className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
            <span>Lab funding campaigns ({piCampaigns.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {piCampaigns.map((c) => (
              <BezelCard key={c.id} interactive innerClassName="p-5 space-y-3">
                <a
                  href={`#/funding/${c.id}`}
                  className="group flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                      {c.disclosureScore}%{" "}
                      {c.ndaRequiredForDeepDetails && c.disclosureTier === "OPEN_SCIENCE"
                        ? "Verified · NDA"
                        : tierLabel(c.disclosureTier)}
                    </div>
                    <h3 className="mt-1 text-base font-semibold text-[var(--ink)] group-hover:text-[var(--oxford)] transition-colors leading-snug">
                      {c.title}
                    </h3>
                  </div>
                  <ArrowUpRight
                    className="h-4 w-4 shrink-0 text-[var(--ink-faint)] group-hover:text-[var(--oxford)] mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </a>
                <div className="space-y-1.5">
                  <div className="h-1.5 w-full rounded-full bg-[var(--paper-deep)] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, c.progressPct)}%`,
                        background: c.status === "FUNDED" ? "var(--moss)" : "var(--oxford)",
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono text-xs text-[var(--ink-soft)] tabular-nums">
                    <span>
                      {fmtMoney(c.raisedAmountUsd, "USD")} of {fmtMoney(c.goalAmountUsd, "USD")}
                    </span>
                    <span>{c.progressPct}% funded</span>
                  </div>
                </div>
              </BezelCard>
            ))}
          </div>
        </section>
      )}

      {/* Linked PI Lab Blogs */}
      {piBlogs.length > 0 && (
        <section aria-label="Published lab notes" className="pt-2 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
            <Newspaper className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
            <span>Lab notes &amp; scholarly essays ({piBlogs.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {piBlogs.slice(0, 4).map((post) => (
              <BezelCard key={post.id} interactive innerClassName="p-5 space-y-2">
                <a
                  href={`#/blogs/${post.id}`}
                  className="group flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-[var(--ink-faint)]">
                      <span className="font-semibold text-[var(--oxford)]">
                        {blogCategoryLabel(post.category)}
                      </span>
                      <span className="font-mono tabular-nums">· {post.readMinutes} min read</span>
                    </div>
                    <h3 className="serif text-base sm:text-lg font-medium text-[var(--ink)] group-hover:text-[var(--oxford)] transition-colors leading-snug">
                      {post.title}
                    </h3>
                    <p className="line-clamp-2 text-xs text-[var(--ink-soft)]">{post.summary}</p>
                  </div>
                  <ArrowUpRight
                    className="h-4 w-4 shrink-0 text-[var(--ink-faint)] group-hover:text-[var(--oxford)] mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </a>
              </BezelCard>
            ))}
          </div>
        </section>
      )}

      {/* Cosine k-NN Similar Faculty & Research Groups */}
      {similarFaculty.length > 0 && (
        <section aria-label="Related Faculty & Research Groups" className="pt-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
              <Compass className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
              <span>Related Faculty &amp; Research Groups</span>
            </div>
            <span className="font-mono text-[11px] text-[var(--ink-faint)]">
              Vector Cosine k-NN
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {similarFaculty.map((item) => (
              <BezelCard
                key={`${item.entityType}-${item.entityId}`}
                interactive
                innerClassName="p-5 space-y-3"
              >
                <a
                  href={toHashHref(item.route)}
                  className="group flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-deep))] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--oxford)] tabular-nums">
                        {item.matchPercent}% match
                      </span>
                      <span className="font-mono text-[10.5px] text-[var(--ink-faint)] tabular-nums">
                        cos {item.cosineSimilarity.toFixed(2)}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-[var(--ink)] group-hover:text-[var(--oxford)] transition-colors leading-snug">
                      {item.title}
                    </h3>
                    {item.subtitle && (
                      <p className="text-xs text-[var(--ink-soft)] truncate">{item.subtitle}</p>
                    )}
                  </div>
                  <ArrowUpRight
                    className="h-4 w-4 shrink-0 text-[var(--ink-faint)] group-hover:text-[var(--oxford)] mt-0.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </a>
                {item.sharedConcepts && item.sharedConcepts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {item.sharedConcepts.slice(0, 4).map((concept) => (
                      <span
                        key={concept}
                        className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]"
                      >
                        {concept}
                      </span>
                    ))}
                  </div>
                )}
              </BezelCard>
            ))}
          </div>
        </section>
      )}

      {/* COPYRIGHT-COMPLIANT PAPER VIEW & AI REVIEW JUDGE MODAL */}
      {selectedMaterial && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-6 backdrop-blur-sm"
          style={{ background: "var(--scrim)" }}
          onClick={() => setSelectedMaterialId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reader-modal-title"
            className="w-full max-w-3xl max-h-[94dvh] sm:max-h-[90dvh] flex flex-col rounded-t-[26px] sm:rounded-[24px] bg-[var(--paper-raised)] shadow-2xl ring-1 ring-[var(--rule-strong)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Scroll Progress Hairline Bar */}
            <div className="h-1 w-full bg-[var(--paper-deep)] shrink-0" aria-hidden="true">
              <div
                className="h-full transition-all duration-150"
                style={{
                  width: `${readerScrollPct}%`,
                  background: "var(--cta-gradient)",
                }}
              />
            </div>

            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 px-5 sm:px-8 py-4 sm:py-5 border-b border-[var(--rule)]">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-soft)]">
                    {formatMaterialType(selectedMaterial.materialType)}
                  </span>
                  {selectedMaterial.requiredForContact && (
                    <span
                      className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                      style={{
                        background: "color-mix(in srgb, var(--oxford) 11%, transparent)",
                        color: "var(--oxford)",
                      }}
                    >
                      Required for DM
                    </span>
                  )}
                  {(selectedMaterial.myReviewVerified || selectedMaterial.readByMe) && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                      style={{
                        background: "color-mix(in srgb, var(--moss) 12%, transparent)",
                        color: "var(--moss)",
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      {selectedMaterial.myReviewVerified
                        ? `Verified Review${
                            selectedMaterial.myComprehensionScore != null
                              ? ` · ${selectedMaterial.myComprehensionScore}/100`
                              : ""
                          }`
                        : "Completed"}
                    </span>
                  )}
                </div>

                <h2
                  id="reader-modal-title"
                  className="editorial-display text-xl sm:text-2xl text-[var(--ink)] leading-snug"
                >
                  {selectedMaterial.title}
                </h2>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-soft)]">
                  <span>{hub.fullName}</span>
                  {selectedMaterial.venue && <span>· {selectedMaterial.venue}</span>}
                  {selectedMaterial.publicationYear && (
                    <span className="font-mono tabular-nums">· {selectedMaterial.publicationYear}</span>
                  )}
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    · <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    {selectedMaterial.estimatedReadMinutes} min review
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedMaterialId(null)}
                aria-label="Close reader"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)] transition-colors"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div
              ref={readerScrollRef}
              onScroll={handleReaderScroll}
              className="flex-1 overflow-y-auto ledger-scroll px-5 sm:px-8 py-6 space-y-6"
            >
              {/* Official DOI + Publisher Copyright Notice */}
              <div className="rounded-2xl border border-[color-mix(in_srgb,var(--oxford)_28%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_7%,var(--paper))] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--oxford)]">
                    <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>Official Publisher Access &amp; Copyright Compliance</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedDoiInfo && (
                      <a
                        href={selectedDoiInfo.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--oxford)] px-3.5 py-1.5 font-mono text-xs font-semibold text-white hover:opacity-92 transition-opacity"
                      >
                        <span>DOI: {selectedDoiInfo.doi}</span>
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </a>
                    )}
                    {selectedExternalHref &&
                      (!selectedDoiInfo ||
                        !selectedExternalHref.includes(selectedDoiInfo.doi)) && (
                        <a
                          href={selectedExternalHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--paper-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxford)] ring-1 ring-[var(--rule-strong)] hover:ring-[var(--oxford)] transition-colors"
                        >
                          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Publisher / Preprint Link</span>
                        </a>
                      )}
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-[var(--ink-soft)]">
                  InsightNest shares abstracts and official DOIs only. Read the full paper via the DOI link, then submit your methodological &amp; section review below for AI cross-check verification.
                </p>
              </div>

              {/* Shared Abstract */}
              <div className="rounded-2xl bg-[var(--paper)] p-5 space-y-2 ring-1 ring-[var(--rule)]">
                <div className="text-xs font-semibold text-[var(--oxford)]">Shared Abstract</div>
                <p
                  className="max-w-[65ch] text-[var(--ink)]"
                  style={{
                    fontFamily: "var(--font-editorial)",
                    fontSize: "17px",
                    lineHeight: 1.75,
                  }}
                >
                  {selectedMaterial.summary}
                </p>
              </div>

              {/* Key Takeaways */}
              {selectedMaterial.keyTakeaways && (
                <div className="rounded-2xl bg-[var(--paper)] p-5 space-y-2 ring-1 ring-[var(--rule)]">
                  <div className="text-xs font-semibold text-[var(--ink)]">Key takeaways</div>
                  <div className="max-w-[65ch] text-sm leading-7 text-[var(--ink-soft)] whitespace-pre-line">
                    {selectedMaterial.keyTakeaways}
                  </div>
                </div>
              )}

              {/* Paper Section Structure (sectionOutline chips) */}
              {selectedMaterial.sectionOutline && selectedMaterial.sectionOutline.length > 0 && (
                <div className="rounded-2xl bg-[var(--paper)] p-5 space-y-3 ring-1 ring-[var(--rule)]">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                    <Layers className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} aria-hidden="true" />
                    <span>Paper Section Structure (cross-checked by AI Review Judge)</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedMaterial.sectionOutline.map((sec) => (
                      <span
                        key={sec}
                        className="rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3 py-1 text-xs font-medium text-[var(--ink)]"
                      >
                        {sec}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Embedded Agent 1A: Synthesize Methodology & Viva Prep */}
              <div className="rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--oxford)]">
                      <Microscope className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      <span>Methodological Companion</span>
                    </div>
                    <p className="text-xs text-[var(--ink-soft)]">
                      Extract core methodological assumptions, edge cases, and targeted Viva rehearsal questions.
                    </p>
                  </div>

                  <PillButton
                    variant="ghost"
                    withIcon={false}
                    disabled={synthesizingId === selectedMaterial.id}
                    onClick={() => void handleSynthesizePaper(selectedMaterial)}
                    className="!py-2 !px-4 !text-xs"
                  >
                    {synthesizingId === selectedMaterial.id
                      ? "Synthesizing..."
                      : activeSynthesis
                      ? "Refresh Synthesis"
                      : "Synthesize Methodology & Viva Prep"}
                  </PillButton>
                </div>

                {activeSynthesis && (
                  <div className="space-y-4 border-t border-[var(--rule)] pt-4">
                    <div className="rounded-xl bg-[var(--paper-raised)] p-4 ring-1 ring-[var(--rule)] space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--oxford)]">
                          Methodological thesis
                        </span>
                        {activeSynthesis.remainingCredits != null && (
                          <span className="font-mono text-[11px] text-[var(--ink-faint)] tabular-nums">
                            {activeSynthesis.remainingCredits} monthly AI credits left
                          </span>
                        )}
                      </div>
                      <p className="text-sm leading-relaxed text-[var(--ink)]">
                        {activeSynthesis.methodologicalThesis}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {activeSynthesis.keyAssumptions.length > 0 && (
                        <div className="rounded-xl bg-[var(--paper-raised)] p-3.5 ring-1 ring-[var(--rule)] space-y-2">
                          <div className="text-xs font-semibold text-[var(--ink)]">
                            Key assumptions
                          </div>
                          <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--ink-soft)]">
                            {activeSynthesis.keyAssumptions.map((a, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--oxford)]" />
                                <span>{a}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {activeSynthesis.vulnerableEdgeCases.length > 0 && (
                        <div className="rounded-xl bg-[var(--paper-raised)] p-3.5 ring-1 ring-[var(--rule)] space-y-2">
                          <div className="text-xs font-semibold text-[var(--ink)]">
                            Vulnerable edge cases &amp; limitations
                          </div>
                          <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--ink-soft)]">
                            {activeSynthesis.vulnerableEdgeCases.map((edge, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--oxblood)]" />
                                <span>{edge}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {activeSynthesis.vivaPrepQuestions.length > 0 && (
                      <div className="rounded-xl bg-[var(--paper-raised)] p-4 ring-1 ring-[var(--rule)] space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--ink)]">
                            Viva rehearsal questions
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setTopicFocus(selectedMaterial.title);
                              setSelectedMaterialId(null);
                              selectTab("interview");
                            }}
                            className="text-xs font-semibold text-[var(--oxford)] hover:underline"
                          >
                            Open AI Viva
                          </button>
                        </div>
                        <ol className="list-decimal pl-4 space-y-1.5 text-xs leading-relaxed text-[var(--ink-soft)]">
                          {activeSynthesis.vivaPrepQuestions.map((q, idx) => (
                            <li key={idx} className="text-[var(--ink)]">
                              {q}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {activeSynthesis.relatedLibraryResources.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[var(--ink-faint)]">
                          Related archive resources
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {activeSynthesis.relatedLibraryResources.map((res) => (
                            <a
                              key={res.id}
                              href={toHashHref(res.route)}
                              onClick={() => setSelectedMaterialId(null)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-3 py-1 text-xs font-medium text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                            >
                              <span>{res.title}</span>
                              <span className="font-mono text-[10.5px] text-[var(--oxford)] tabular-nums">
                                {res.similarityPercent}%
                              </span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Scholarly Citation Block */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[var(--ink-faint)]">
                  Cite this reading
                </div>
                <CitationBlock
                  title={selectedMaterial.title}
                  authors={[hub.fullName]}
                  year={selectedMaterial.publicationYear ?? undefined}
                  venue={selectedMaterial.venue ?? formatMaterialType(selectedMaterial.materialType)}
                  url={
                    selectedDoiInfo
                      ? selectedDoiInfo.href
                      : selectedExternalHref
                      ? selectedExternalHref
                      : `${window.location.origin}${window.location.pathname}#/faculty/${hub.userId}?openMaterial=${selectedMaterial.id}`
                  }
                  refCode={`FM-${selectedMaterial.id}`}
                />
              </div>

              {/* AI PAPER REVIEW CROSS-CHECK JUDGE PANEL */}
              {session.signedIn && !isOwnHub && (
                <div className="rounded-2xl border border-[var(--rule-strong)] bg-[var(--paper)] p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <h3 className="text-base font-bold tracking-tight text-[var(--ink)]">
                        Submit Paper Review for Verification
                      </h3>
                      <p className="max-w-[60ch] text-xs leading-relaxed text-[var(--ink-soft)]">
                        Discuss the paper&apos;s methodology, main sections/subsections, empirical setup, and limitations in your own words (minimum 25 words). Verbatim abstract copy-pasting is automatically flagged and rejected.
                      </p>
                    </div>
                    <span
                      className="rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums"
                      style={
                        reviewWordCount >= 25
                          ? {
                              background: "color-mix(in srgb, var(--moss) 12%, var(--paper-raised))",
                              color: "var(--moss)",
                            }
                          : {
                              background: "var(--paper-deep)",
                              color: "var(--ink-soft)",
                            }
                      }
                    >
                      {reviewWordCount} / 25+ words
                    </span>
                  </div>

                  <textarea
                    id="paper-review-input"
                    rows={5}
                    value={reviewText}
                    onChange={(e) => setReviewText(e.target.value)}
                    placeholder="Analyze the core methodology, how the empirical experiments validate the hypothesis across the paper's sections, and one limitation or follow-up question..."
                    className="w-full resize-y rounded-xl bg-[var(--paper-raised)] px-4 py-3 text-sm leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-faint)] ring-1 ring-[var(--rule-strong)] focus:ring-2 focus:ring-[var(--oxford)] outline-none transition-shadow duration-300"
                  />

                  {/* Live or Persisted Verdict Display */}
                  {(activeVerdict ||
                    selectedMaterial.myReviewVerified ||
                    selectedMaterial.myComprehensionScore != null) && (
                    <div
                      className="rounded-2xl p-4 space-y-3"
                      style={
                        activeVerdict
                          ? activeVerdict.verified
                            ? {
                                background: "color-mix(in srgb, var(--moss) 9%, var(--paper-raised))",
                                boxShadow:
                                  "inset 0 0 0 1px color-mix(in srgb, var(--moss) 30%, transparent)",
                              }
                            : {
                                background:
                                  "color-mix(in srgb, var(--oxblood) 8%, var(--paper-raised))",
                                boxShadow:
                                  "inset 0 0 0 1px color-mix(in srgb, var(--oxblood) 30%, transparent)",
                              }
                          : {
                              background: "color-mix(in srgb, var(--moss) 9%, var(--paper-raised))",
                              boxShadow:
                                "inset 0 0 0 1px color-mix(in srgb, var(--moss) 30%, transparent)",
                            }
                      }
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2 text-xs font-semibold">
                          {(activeVerdict ? activeVerdict.verified : selectedMaterial.myReviewVerified) ? (
                            <span className="inline-flex items-center gap-1.5 text-[var(--moss)]">
                              <CheckCircle2 className="h-4 w-4" strokeWidth={1.85} />
                              <span>Verified by AI Cross-Check Judge</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[var(--oxblood)]">
                              <AlertTriangle className="h-4 w-4" strokeWidth={1.85} />
                              <span>
                                {activeVerdict?.abstractCopyPasteDetected
                                  ? "Abstract copy-pasting detected · Revision required"
                                  : "Additional section & methodology depth needed"}
                              </span>
                            </span>
                          )}
                        </div>

                        <span className="rounded-full bg-[var(--paper)] px-3 py-0.5 font-mono text-xs font-bold text-[var(--ink)] tabular-nums ring-1 ring-[var(--rule)]">
                          Comprehension:{" "}
                          {activeVerdict
                            ? activeVerdict.comprehensionScore
                            : selectedMaterial.myComprehensionScore ?? 0}
                          /100
                        </span>
                      </div>

                      {(activeVerdict?.feedback || selectedMaterial.myJudgeFeedback) && (
                        <p className="text-xs leading-relaxed text-[var(--ink)]">
                          {activeVerdict?.feedback ?? selectedMaterial.myJudgeFeedback}
                        </p>
                      )}

                      {((activeVerdict?.matchedSections?.length ?? 0) > 0 ||
                        (selectedMaterial.myMatchedSections?.length ?? 0) > 0) && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-[var(--moss)]">
                            Matched sections:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {(activeVerdict?.matchedSections ??
                              selectedMaterial.myMatchedSections ??
                              []
                            ).map((sec) => (
                              <span
                                key={sec}
                                className="rounded-full border border-[color-mix(in_srgb,var(--moss)_34%,var(--rule))] bg-[color-mix(in_srgb,var(--moss)_12%,var(--paper))] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--moss)]"
                              >
                                {sec}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {activeVerdict && activeVerdict.missingSections.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                            Sections to address further:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {activeVerdict.missingSections.map((sec) => (
                              <span
                                key={sec}
                                className="rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200"
                              >
                                {sec}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Sticky Footer */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-8 py-4 border-t border-[var(--rule)] bg-[var(--paper-raised)]"
              style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
            >
              {!session.signedIn ? (
                <>
                  <p className="text-xs text-[var(--ink-soft)]">
                    Sign in to submit your paper review and unlock direct messaging.
                  </p>
                  <PillLink
                    href={`#/login?next=${encodeURIComponent(
                      `/faculty/${facultyId}?openMaterial=${selectedMaterial.id}`
                    )}`}
                    variant="accent"
                  >
                    Sign in
                  </PillLink>
                </>
              ) : isOwnHub ? (
                <div className="flex w-full items-center justify-between gap-3">
                  <span className="text-xs text-[var(--ink-soft)]">
                    Students see only the shared abstract, DOI link, and section structure above.
                  </span>
                  <PillButton variant="ghost" onClick={() => setSelectedMaterialId(null)}>
                    Close
                  </PillButton>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-3">
                    {canSendDm ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMaterialId(null);
                          selectTab("message");
                        }}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
                        style={{ color: "var(--moss)" }}
                      >
                        Go to Direct message
                        <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    ) : nextOtherUnread ? (
                      <button
                        type="button"
                        onClick={() => openMaterialReader(nextOtherUnread)}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-soft)] hover:text-[var(--oxford)] transition-colors"
                      >
                        Next required work
                        <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedMaterialId(null)}
                        className="text-sm font-medium text-[var(--ink-soft)] hover:text-[var(--ink)] transition-colors"
                      >
                        Close
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {!isPaperOrPreprint && !selectedMaterial.requiredForContact && (
                      <PillButton
                        variant="ghost"
                        withIcon={false}
                        onClick={() => void handleMarkNonPaperRead(selectedMaterial)}
                        disabled={markingGuideRead || verifyingReview}
                      >
                        {markingGuideRead ? "Saving..." : "Mark guide read"}
                      </PillButton>
                    )}

                    <PillButton
                      variant="accent"
                      withIcon={false}
                      onClick={() => void handleVerifyReview(selectedMaterial)}
                      disabled={verifyingReview || markingGuideRead}
                    >
                      <span className="inline-flex items-center gap-2">
                        <FileCheck2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        {verifyingReview
                          ? "Cross-checking review..."
                          : selectedMaterial.myReviewVerified
                          ? "Re-verify paper review"
                          : "Submit Paper Review for Verification"}
                      </span>
                    </PillButton>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
