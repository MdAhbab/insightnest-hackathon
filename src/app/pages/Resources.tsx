import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Download,
  FileText,
  Lock,
  Quote,
  Search,
  Upload,
  X,
} from "lucide-react";
import { PageIntro } from "../components/PageIntro";
import { ActionDrawer, DField, DGrid, DSection } from "../components/ActionDrawer";
import { ApiError } from "../api/client";
import { useSession } from "../providers/SessionProvider";
import { useToast } from "../components/Toast";
import { useSavedItems } from "../hooks/useSavedItems";
import {
  CitationBlock,
  ScrollableTabRow,
} from "../components/AcademicPrimitives";
import {
  BezelCard,
  CleanEmptyState,
  PillButton,
  PillLink,
} from "../components/DesignPrimitives";
import {
  EDITORIAL_GALLERY,
  fallbackCampusImageBySeed,
} from "../components/EditorialMedia";
import {
  resourcesList,
  resourcesUpload,
  resourceDownload,
  resourceDownloadUrl,
  type ResourceDto,
} from "../api/endpoints";

type UploadResourceType = "PAPER" | "BOOK" | "DATASET" | "SLIDES" | "GUIDE";

const UPLOAD_TYPES: { value: UploadResourceType; label: string }[] = [
  { value: "PAPER", label: "Research Paper" },
  { value: "GUIDE", label: "Methodological Guide" },
  { value: "DATASET", label: "Dataset / Code" },
  { value: "SLIDES", label: "Lecture Slides" },
  { value: "BOOK", label: "Monograph / Book" },
];

const ACCEPTED_FILE_EXTENSIONS = ".pdf,.pptx,.ppt,.doc,.docx,.csv,.json,.zip,.md,.txt";

function fmtSize(bytes: number | null | undefined): string {
  if (bytes == null) return "Download";
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1_024) return `${Math.round(bytes / 1_024)} KB`;
  return `${bytes} B`;
}

function fmtPages(pages: number | null | undefined): string | null {
  if (pages == null || pages <= 0) return null;
  return pages === 1 ? "1 page" : `${pages} pages`;
}

function inferTypeFromFileName(name: string): UploadResourceType {
  const lower = name.toLowerCase();
  if (lower.endsWith(".pptx") || lower.endsWith(".ppt")) return "SLIDES";
  if (lower.endsWith(".csv") || lower.endsWith(".json") || lower.endsWith(".zip")) return "DATASET";
  if (lower.endsWith(".md") || lower.endsWith(".txt")) return "GUIDE";
  return "PAPER";
}

function Skeleton() {
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
      {Array.from({ length: 6 }).map((_, i) => (
        <BezelCard key={i} innerClassName="p-6">
          <div className="h-4 w-24 rounded-full bg-[var(--paper-deep)] motion-safe:animate-pulse" />
          <div className="mt-4 h-5 w-3/4 rounded-full bg-[var(--paper-deep)] motion-safe:animate-pulse" />
          <div className="mt-3 h-4 w-1/2 rounded-full bg-[var(--paper-deep)] motion-safe:animate-pulse" />
        </BezelCard>
      ))}
    </div>
  );
}

export default function Resources() {
  const { session } = useSession();
  const toast = useToast();
  const { isSaved, toggle: toggleSaved } = useSavedItems();

  const [activeType, setActiveType] = useState<string>("All");
  const [savedOnly, setSavedOnly] = useState(false);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<ResourceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  // Quick Cite drawer
  const [citeTarget, setCiteTarget] = useState<ResourceDto | null>(null);

  // Upload drawer (Learner, Faculty, Admin)
  const canUpload =
    session.signedIn &&
    (session.role === "Learner" || session.role === "Faculty" || session.role === "Admin");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<{
    title: string;
    description: string;
    author: string;
    year: string;
    pages: string;
    field: string;
    resourceType: UploadResourceType;
    publicAccess: boolean;
    file: File | null;
  }>({
    title: "",
    description: "",
    author: "",
    year: String(new Date().getFullYear()),
    pages: "",
    field: "Computer Science",
    resourceType: "PAPER",
    publicAccess: true,
    file: null,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await resourcesList({ page: 0, size: 100 });
      setItems(data.content);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load resources.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const formatTabs = useMemo(() => {
    const base = ["All", "PAPER", "BOOK", "DATASET", "SLIDES", "GUIDE", "PDF"];
    const extra = new Set<string>();
    for (const r of items) {
      const t = (r.resourceType ?? "").trim().toUpperCase();
      if (t && !base.includes(t)) extra.add(t);
    }
    return [...base, ...Array.from(extra)].filter((t) => {
      if (t === "All" || ["PAPER", "BOOK", "DATASET", "SLIDES", "GUIDE"].includes(t)) return true;
      return items.some((r) => (r.resourceType ?? "").toUpperCase() === t);
    });
  }, [items]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return items.filter((r) => {
      if (savedOnly && !isSaved("RESOURCE", r.id)) return false;
      const rType = (r.resourceType ?? "").toUpperCase();
      const matchesType = activeType === "All" || rType === activeType;
      const matchesQuery =
        !term ||
        r.title.toLowerCase().includes(term) ||
        (r.author ?? "").toLowerCase().includes(term) ||
        (r.field ?? "").toLowerCase().includes(term) ||
        (r.description ?? "").toLowerCase().includes(term);
      return matchesType && matchesQuery;
    });
  }, [items, activeType, savedOnly, q, isSaved]);

  const handleDownload = async (r: ResourceDto) => {
    if (!session.signedIn && r.publicAccess === false) {
      window.location.hash = `#/login?next=/resources/${r.id}`;
      return;
    }
    setDownloadingId(r.id);
    try {
      const blobUrl = await resourceDownload(r.id);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = r.fileName ?? r.title;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch {
      try {
        const fallback = resourceDownloadUrl(r.id);
        const a = document.createElement("a");
        a.href = fallback;
        a.download = r.fileName ?? r.title;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.click();
      } catch {
        toast("Unable to download file right now.", "err");
      }
    } finally {
      setDownloadingId(null);
    }
  };

  const handleToggleBookmark = async (r: ResourceDto) => {
    const wasSaved = isSaved("RESOURCE", r.id);
    await toggleSaved("RESOURCE", r.id, {
      title: r.title,
      subtitle: [r.author, r.field].filter(Boolean).join(" · ") || "Library Resource",
      route: `#/resources/${r.id}`,
    });
    if (session.signedIn) {
      toast(
        wasSaved ? "Removed from saved library" : "Saved to your library",
        wasSaved ? "info" : "ok"
      );
    }
  };

  const attachSelectedFile = (file: File | null) => {
    if (!file) {
      setForm((prev) => ({ ...prev, file: null }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      file,
      resourceType: inferTypeFromFileName(file.name),
      title: prev.title.trim()
        ? prev.title
        : file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "),
    }));
  };

  const handleUploadSubmit = async () => {
    if (!form.title.trim()) {
      toast("Please enter a resource title.", "err");
      return;
    }
    if (!form.file) {
      toast("Please choose a file to upload.", "err");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("title", form.title.trim());
      if (form.description.trim()) fd.append("description", form.description.trim());
      fd.append("publicAccess", String(form.publicAccess));
      if (form.author.trim()) fd.append("author", form.author.trim());
      if (form.year.trim() && !Number.isNaN(Number(form.year))) {
        fd.append("year", form.year.trim());
      }
      if (form.pages.trim() && !Number.isNaN(Number(form.pages))) {
        fd.append("pages", form.pages.trim());
      }
      if (form.field.trim()) fd.append("field", form.field.trim());
      fd.append("resourceType", form.resourceType);
      fd.append("file", form.file);

      await resourcesUpload(fd);
      toast("Resource published to the academic archive", "ok");
      setUploadOpen(false);
      setForm({
        title: "",
        description: "",
        author: "",
        year: String(new Date().getFullYear()),
        pages: "",
        field: "Computer Science",
        resourceType: "PAPER",
        publicAccess: true,
        file: null,
      });
      await load();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Upload failed.", "err");
    } finally {
      setUploading(false);
    }
  };

  return (
    <main className="pb-24">
      <PageIntro
        index="Library"
        kicker="Open Academic Archive"
        title="Research guides, papers, and datasets"
        lede="Download curated study materials with ready-to-cite BibTeX and APA entries, or consult the Archive Librarian across the collection."
        meta={loading ? "Loading..." : `${items.length} catalogued works`}
      />

      <section className="mx-auto max-w-[1280px] px-5 sm:px-8">
        {/* Documentary Open Academic Archive Banner */}
        <BezelCard className="mb-6" innerClassName="surface-academic-aura p-5 sm:p-6">
          <div className="grid grid-cols-1 items-center gap-5 lg:grid-cols-12">
            <div className="min-w-0 space-y-2 lg:col-span-8">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)]">
                <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Curated Monographs, Datasets &amp; Replication Guides</span>
              </div>
              <h2 className="serif text-lg font-medium text-[var(--ink)] sm:text-xl">
                Primary scholarly sources with inline preview and ready-to-cite BibTeX &amp; RIS
              </h2>
              <p className="max-w-[62ch] text-sm leading-relaxed text-[var(--ink-soft)]">
                Inspect PDF manuscripts, tabular CSV datasets, and Markdown lab guides directly in the browser, or query the Archive Librarian with numbered <code className="font-mono text-xs">[n]</code> source citations.
              </p>
            </div>
            <div className="lg:col-span-4">
              <div className="relative aspect-[21/9] overflow-hidden rounded-[14px] border border-[var(--rule)] bg-[var(--paper-deep)] lg:aspect-[16/9]">
                <img
                  src={EDITORIAL_GALLERY.archive}
                  alt="University research library archive stacks and reading room"
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = fallbackCampusImageBySeed("academic-archive");
                  }}
                  className="h-full w-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/68 via-black/22 to-transparent px-3.5 py-2"
                >
                  <span className="font-mono text-[11px] font-medium text-white/92 tabular-nums">
                    Inline PDF &amp; CSV reader · .bib / .ris export
                  </span>
                </div>
              </div>
            </div>
          </div>
        </BezelCard>

        {/* Search & Action Bar */}
        <BezelCard className="mb-8" innerClassName="p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-1 items-center gap-3 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-4 py-2.5">
              <Search className="h-4 w-4 shrink-0 text-[var(--ink-faint)]" strokeWidth={1.75} />
              <input
                aria-label="Search resources"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by title, author, or discipline..."
                className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--ink-faint)]"
              />
              {q && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQ("")}
                  className="rounded-full p-0.5 text-[var(--ink-faint)] hover:text-[var(--ink)]"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <PillLink href="#/resources/librarian" variant="ghost">
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.75} />
                  Ask Librarian
                </span>
              </PillLink>
              <PillLink href="#/publishing" variant="ghost">
                Publishing Studio
              </PillLink>
              {canUpload && (
                <PillButton
                  variant="accent"
                  withIcon={false}
                  onClick={() => setUploadOpen(true)}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Upload resource
                  </span>
                </PillButton>
              )}
            </div>
          </div>

          <div className="mt-4 border-t border-[var(--rule)] pt-4">
            <ScrollableTabRow ariaLabel="Resource format filters">
              {formatTabs.map((t) => {
                const active = activeType === t;
                const count =
                  t === "All"
                    ? items.length
                    : items.filter((r) => (r.resourceType ?? "").toUpperCase() === t).length;
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={active}
                    data-active={active ? "true" : undefined}
                    onClick={() => setActiveType(t)}
                    className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? "bg-[var(--ink)] text-[var(--paper)]"
                        : "bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <span>{t === "All" ? "All formats" : t}</span>
                    <span className="font-mono text-[11px] tabular-nums opacity-75">{count}</span>
                  </button>
                );
              })}

              {session.signedIn && (
                <button
                  type="button"
                  aria-pressed={savedOnly}
                  onClick={() => setSavedOnly((s) => !s)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    savedOnly
                      ? "bg-[color-mix(in_srgb,var(--oxford)_13%,var(--paper-raised))] text-[var(--oxford)] ring-1 ring-[color-mix(in_srgb,var(--oxford)_35%,transparent)]"
                      : "bg-[var(--paper-deep)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                  }`}
                >
                  <Bookmark
                    className="h-3 w-3"
                    strokeWidth={1.75}
                    fill={savedOnly ? "currentColor" : "none"}
                  />
                  <span>Saved</span>
                </button>
              )}
            </ScrollableTabRow>
          </div>
        </BezelCard>

        {loading && <Skeleton />}

        {!loading && error && (
          <CleanEmptyState
            title="Could not load the resource library"
            description={error}
            action={
              <PillButton variant="ghost" withIcon={false} onClick={load}>
                Retry
              </PillButton>
            }
          />
        )}

        {!loading && !error && filtered.length === 0 && (
          <CleanEmptyState
            title="No matching resources"
            description="Try a different format filter or search keyword, or contribute a paper or dataset to the archive."
            action={
              <PillButton
                variant="ghost"
                withIcon={false}
                onClick={() => {
                  setActiveType("All");
                  setSavedOnly(false);
                  setQ("");
                }}
              >
                Reset filters
              </PillButton>
            }
          />
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {filtered.map((r) => {
              const saved = isSaved("RESOURCE", r.id);
              const pagesLabel = fmtPages(r.pages);
              return (
                <BezelCard key={r.id} interactive innerClassName="flex h-full flex-col p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--oxford)]">
                        <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        {r.resourceType ?? "PAPER"}
                      </span>
                      {r.field && (
                        <>
                          <span className="text-[var(--ink-faint)]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs font-medium text-[var(--ink-soft)]">
                            {r.field}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {r.publicAccess === false && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]">
                          <Lock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                          Members
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleBookmark(r)}
                        aria-pressed={saved}
                        aria-label={saved ? "Remove from saved library" : "Save resource"}
                        title={saved ? "Saved in your library" : "Save resource"}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                          saved
                            ? "border-[color-mix(in_srgb,var(--oxford)_35%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-raised))] text-[var(--oxford)]"
                            : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-soft)] hover:text-[var(--oxford)]"
                        }`}
                      >
                        <Bookmark
                          className="h-3.5 w-3.5"
                          strokeWidth={1.75}
                          fill={saved ? "currentColor" : "none"}
                        />
                      </button>
                    </div>
                  </div>

                  <h2 className="serif mt-3.5 text-xl font-medium leading-snug text-[var(--ink)]">
                    <a
                      href={`#/resources/${r.id}`}
                      className="transition-colors hover:text-[var(--oxford)]"
                    >
                      {r.title}
                    </a>
                  </h2>

                  <div className="mt-1.5 text-xs text-[var(--ink-soft)]">
                    {[
                      r.author || "InsightNest Library",
                      r.year != null ? String(r.year) : null,
                      pagesLabel,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>

                  {r.description && (
                    <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-[var(--ink-soft)]">
                      {r.description}
                    </p>
                  )}

                  <div className="mt-auto pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--rule)] pt-4">
                      <a
                        href={`#/resources/${r.id}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--oxford)] hover:underline"
                      >
                        <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Preview &amp; details</span>
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </a>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCiteTarget(r)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-soft)] transition-colors hover:border-[var(--rule-strong)] hover:text-[var(--oxford)]"
                        >
                          <Quote className="h-3 w-3" strokeWidth={1.75} />
                          <span>Cite</span>
                        </button>

                        <button
                          type="button"
                          disabled={downloadingId === r.id}
                          onClick={() => handleDownload(r)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule-strong)] bg-[var(--paper)] px-3.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-[var(--ink)] transition-colors hover:border-[var(--oxford)] hover:text-[var(--oxford)] disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>
                            {downloadingId === r.id ? "Downloading..." : fmtSize(r.fileSize)}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </BezelCard>
              );
            })}
          </div>
        )}
      </section>

      {/* Quick Citation Drawer */}
      <ActionDrawer
        open={citeTarget != null}
        onClose={() => setCiteTarget(null)}
        kicker="Bibliographic Export"
        title={citeTarget?.title ?? "Cite resource"}
      >
        {citeTarget && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--ink-soft)]">
              Copy a formatted reference or download a `.bib` / `.ris` file for Zotero, Mendeley, or Overleaf.
            </p>
            <CitationBlock
              title={citeTarget.title}
              authors={citeTarget.author ?? "InsightNest Archive"}
              year={citeTarget.year ?? undefined}
              venue={citeTarget.field ? `InsightNest Library (${citeTarget.field})` : "InsightNest Academic Archive"}
              refCode={`RES-${String(citeTarget.id).padStart(4, "0")}`}
              url={
                typeof window !== "undefined"
                  ? `${window.location.origin}${window.location.pathname}#/resources/${citeTarget.id}`
                  : undefined
              }
            />
          </div>
        )}
      </ActionDrawer>

      {/* Upload Resource Drawer */}
      <ActionDrawer
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        kicker="Contribute to Archive"
        title="Upload a scholarly resource"
        footer={
          <>
            <PillButton variant="ghost" withIcon={false} onClick={() => setUploadOpen(false)}>
              Cancel
            </PillButton>
            <PillButton
              variant="accent"
              withIcon={false}
              disabled={uploading}
              onClick={handleUploadSubmit}
            >
              {uploading ? "Uploading..." : "Publish resource"}
            </PillButton>
          </>
        }
      >
        <DSection title="Bibliographic metadata" index="01">
          {/* Resource Type Pills */}
          <div className="space-y-2">
            <span className="block text-[13px] font-medium text-[var(--ink-soft)]">
              Resource format
            </span>
            <div className="flex flex-wrap gap-2">
              {UPLOAD_TYPES.map((t) => {
                const active = form.resourceType === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setForm({ ...form, resourceType: t.value })}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? "bg-[var(--oxford)] text-white"
                        : "bg-[var(--paper)] text-[var(--ink-soft)] ring-1 ring-[var(--rule-strong)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <DField
            label="Title"
            required
            value={form.title}
            onChange={(t) => setForm({ ...form, title: t })}
            placeholder="Quantitative Research Methods Primer"
          />

          <DGrid>
            <DField
              label="Author(s)"
              value={form.author}
              onChange={(t) => setForm({ ...form, author: t })}
              placeholder={session.name || "Author names"}
            />
            <DField
              label="Discipline / Field"
              value={form.field}
              onChange={(t) => setForm({ ...form, field: t })}
              options={[
                "Computer Science",
                "Life Sciences",
                "Engineering",
                "Earth Sciences",
                "Humanities",
                "Social Sciences",
                "General",
              ]}
            />
          </DGrid>

          <DGrid>
            <DField
              label="Publication year"
              value={form.year}
              onChange={(t) => setForm({ ...form, year: t })}
              type="number"
            />
            <DField
              label="Page count (optional)"
              value={form.pages}
              onChange={(t) => setForm({ ...form, pages: t })}
              type="number"
              placeholder="e.g. 14"
            />
          </DGrid>

          <DField
            label="Abstract / Description"
            value={form.description}
            onChange={(t) => setForm({ ...form, description: t })}
            textarea
            placeholder="Summarize the scope, dataset variables, or methodology covered in this file."
          />
        </DSection>

        <DSection title="File attachment & access" index="02">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const dropped = e.dataTransfer.files?.[0] ?? null;
              if (dropped) attachSelectedFile(dropped);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
              dragActive
                ? "border-[var(--oxford)] bg-[color-mix(in_srgb,var(--oxford)_8%,var(--paper))]"
                : "border-[var(--rule-strong)] bg-[var(--paper)] hover:border-[var(--oxford)]"
            }`}
          >
            <input
              ref={fileInputRef}
              id="res-upload-file"
              type="file"
              accept={ACCEPTED_FILE_EXTENSIONS}
              onChange={(e) => attachSelectedFile(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            <Upload className="mx-auto h-5 w-5 text-[var(--oxford)]" strokeWidth={1.75} />
            {form.file ? (
              <div className="mt-2 space-y-1">
                <div className="text-sm font-semibold text-[var(--ink)]">{form.file.name}</div>
                <div className="font-mono text-xs text-[var(--ink-faint)]">
                  {fmtSize(form.file.size)} · Click to replace file
                </div>
              </div>
            ) : (
              <div className="mt-2 space-y-1">
                <div className="text-sm font-semibold text-[var(--ink)]">
                  Drop a file here or click to browse
                </div>
                <div className="font-mono text-[11px] text-[var(--ink-faint)]">
                  Accepted: .pdf, .pptx, .csv, .json, .zip, .md, .txt (up to 20 MB)
                </div>
              </div>
            )}
          </div>

          <label className="flex items-center justify-between rounded-2xl border border-[var(--rule)] bg-[var(--paper)] px-4 py-3 text-sm font-medium text-[var(--ink)]">
            <span>Open public access (allow guest preview &amp; downloads)</span>
            <input
              type="checkbox"
              checked={form.publicAccess}
              onChange={(e) => setForm({ ...form, publicAccess: e.target.checked })}
              className="h-4 w-4 accent-[var(--oxford)]"
            />
          </label>
        </DSection>
      </ActionDrawer>
    </main>
  );
}
