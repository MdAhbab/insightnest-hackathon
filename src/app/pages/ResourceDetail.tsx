import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  BookOpen,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  Lock,
  Trash2,
} from "lucide-react";
import { useRouter } from "../router";
import { DetailShell, DataList, H2, Para } from "../components/DetailShell";
import { Confirm } from "../components/ActionDrawer";
import { ApiError } from "../api/client";
import { fmtDate } from "../api/format";
import { PROTOTYPE_MODE } from "../api/prototype";
import { useSession } from "../providers/SessionProvider";
import { useToast } from "../components/Toast";
import { useSavedItems } from "../hooks/useSavedItems";
import {
  AcademicMetaStrip,
  CitationBlock,
  ScholarlyMarkdown,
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
  resourcesDelete,
  resourcesGet,
  resourceDownload,
  resourceDownloadUrl,
  type ResourceDto,
} from "../api/endpoints";

function fmtSize(bytes: number | null | undefined): string {
  if (bytes == null) return "Not listed";
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1_024) return `${Math.round(bytes / 1_024)} KB`;
  return `${bytes} B`;
}

function fmtPageCount(pages: number | null | undefined): string | null {
  if (pages == null || pages <= 0) return null;
  return pages === 1 ? "1 page" : `${pages} pages`;
}

function safeCatalogDate(iso?: string | null): string {
  if (!iso || !iso.trim()) return "Not listed";
  return fmtDate(iso);
}

function getFileExtension(fileName?: string | null): string {
  if (!fileName) return "";
  const dot = fileName.lastIndexOf(".");
  return dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : "";
}

function parseSimpleCsvPreview(raw: string, maxRows = 25): { headers: string[]; rows: string[][] } {
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, maxRows + 1);
  if (lines.length === 0) return { headers: [], rows: [] };

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]);
  const rows = lines.slice(1).map(splitLine);
  return { headers, rows };
}

function Skeleton() {
  return (
    <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-28 sm:px-8">
      <BezelCard innerClassName="p-8 space-y-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="h-4 rounded-full bg-[var(--paper-deep)] motion-safe:animate-pulse"
            style={{ width: `${82 - i * 11}%` }}
          />
        ))}
      </BezelCard>
    </main>
  );
}

export default function ResourceDetail() {
  const { params } = useRouter();
  const { session } = useSession();
  const toast = useToast();
  const { isSaved, toggle: toggleSaved } = useSavedItems();
  const id = Number(params.id);

  const [r, setR] = useState<ResourceDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [downloading, setDownloading] = useState(false);

  // Inline preview state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewUnavailable, setPreviewUnavailable] = useState(false);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!id || Number.isNaN(id)) {
      setError({ status: 404, message: "Invalid resource identifier." });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await resourcesGet(id);
      setR(data);
    } catch (e) {
      if (e instanceof ApiError) {
        setError({ status: e.status, message: e.message });
      } else {
        setError({ message: "Failed to load resource." });
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const ext = useMemo(() => {
    if (!r) return "";
    const fromName = getFileExtension(r.fileName);
    if (fromName) return fromName;
    if (PROTOTYPE_MODE) return "pdf";
    const t = (r.resourceType ?? "").toUpperCase();
    if (t === "PDF" || t === "PAPER" || t === "BOOK") return "pdf";
    return "";
  }, [r]);

  const isTextPreviewable = ["txt", "md", "csv", "json"].includes(ext);
  const isPdfPreviewable = ext === "pdf";

  useEffect(() => {
    if (!r) return;
    if (r.publicAccess === false && !session.signedIn) {
      setPreviewUrl(null);
      setPreviewText(null);
      return;
    }
    if (!isPdfPreviewable && !isTextPreviewable) {
      setPreviewUrl(null);
      setPreviewText(null);
      return;
    }

    let cancelled = false;
    let createdBlobUrl: string | null = null;

    const loadPreview = async () => {
      setPreviewLoading(true);
      setPreviewUnavailable(false);
      try {
        const blobUrl = await resourceDownload(r.id, true);
        createdBlobUrl = blobUrl;
        if (cancelled) return;

        if (isTextPreviewable) {
          const resp = await fetch(blobUrl);
          const rawText = await resp.text();
          if (!cancelled) {
            setPreviewText(rawText.slice(0, 16_000));
            setPreviewUrl(blobUrl);
          }
        } else {
          setPreviewUrl(blobUrl);
          setPreviewText(null);
        }
      } catch {
        if (!cancelled) {
          if (isPdfPreviewable && r.publicAccess !== false) {
            setPreviewUrl(resourceDownloadUrl(r.id, true));
          } else {
            setPreviewUnavailable(true);
          }
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    };

    void loadPreview();

    return () => {
      cancelled = true;
      if (createdBlobUrl && createdBlobUrl.startsWith("blob:")) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [r, session.signedIn, isPdfPreviewable, isTextPreviewable]);

  const handleDownload = async () => {
    if (!r) return;
    if (!session.signedIn && r.publicAccess === false) {
      window.location.hash = `#/login?next=/resources/${r.id}`;
      return;
    }
    setDownloading(true);
    try {
      const blobUrl = await resourceDownload(r.id, false);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = r.fileName ?? r.title;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      toast("Download started", "ok");
    } catch {
      try {
        const fallback = resourceDownloadUrl(r.id, false);
        const a = document.createElement("a");
        a.href = fallback;
        a.download = r.fileName ?? r.title;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.click();
      } catch {
        toast("Unable to download this file right now.", "err");
      }
    } finally {
      setDownloading(false);
    }
  };

  const handleSaveToggle = async () => {
    if (!r) return;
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

  const handleDeleteResource = async () => {
    if (!r) return;
    try {
      await resourcesDelete(r.id);
      toast("Resource removed from library", "info");
      window.location.hash = "#/resources";
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not delete resource.", "err");
    }
  };

  if (loading) return <Skeleton />;

  if (error) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 pb-24 pt-28 sm:px-8">
        <CleanEmptyState
          title={error.status === 404 ? "Resource not found" : "Could not load resource"}
          description={
            error.status === 404
              ? "The library file you requested does not exist or requires member access."
              : error.message
          }
          action={
            error.status === 404 ? (
              <PillLink href="#/resources" variant="primary">
                Back to library
              </PillLink>
            ) : (
              <PillButton variant="ghost" withIcon={false} onClick={loadDetail}>
                Retry
              </PillButton>
            )
          }
        />
      </main>
    );
  }

  if (!r) return null;

  const refCode = `RES-${String(r.id).padStart(4, "0")}`;
  const sizeLabel = fmtSize(r.fileSize);
  const yearLabel = r.year != null ? String(r.year) : "n.d.";
  const pageCountLabel = fmtPageCount(r.pages);
  const saved = isSaved("RESOURCE", r.id);

  const canDelete = Boolean(
    session.signedIn &&
      (session.role === "Admin" || (r.uploader?.id != null && r.uploader.id === session.user?.id))
  );

  const librarianHref = `#/resources/librarian?q=${encodeURIComponent(
    `What are the key concepts and takeaways in "${r.title}"?`
  )}`;

  const csvTable =
    ext === "csv" && previewText ? parseSimpleCsvPreview(previewText, 25) : null;

  return (
    <>
      <DetailShell
        back={{ href: "#/resources", label: "Resource library" }}
        kicker={`${r.resourceType ?? "PAPER"} · ${refCode}`}
        index={r.resourceType ?? "PAPER"}
        title={r.title}
        meta={[sizeLabel, yearLabel, pageCountLabel].filter(Boolean).join(" · ")}
        lede={
          <>
            By <span className="font-semibold text-[var(--ink)]">{r.author ?? "InsightNest Library"}</span> ({yearLabel}).{" "}
            {r.field ? `Catalogued under ${r.field}. ` : ""}
            {pageCountLabel ? `${pageCountLabel}.` : "Available for scholarly reference and download."}
          </>
        }
        hero={
          <div className="space-y-4">
            <figure className="relative aspect-[21/9] max-h-[240px] w-full overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--paper-deep)]">
              <img
                src={EDITORIAL_GALLERY.archive}
                alt={`${r.title} archived in the InsightNest scholarly library`}
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = fallbackCampusImageBySeed(r.id);
                }}
                className="h-full w-full object-cover"
              />
              <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-black/72 via-black/26 to-transparent px-4 py-2.5 font-mono text-[11px] text-white/92 tabular-nums">
                <span className="truncate">
                  {refCode} · {r.resourceType ?? "PAPER"}
                  {r.field ? ` · ${r.field}` : ""}
                </span>
                <span className="shrink-0 text-white/85">
                  {r.publicAccess === false ? "Member archive" : "Open public archive"}
                </span>
              </figcaption>
            </figure>

            <AcademicMetaStrip
              items={[
                { label: "Reference", value: refCode, mono: true },
                { label: "Author", value: r.author ?? "InsightNest Library" },
                { label: "Discipline", value: r.field ?? "General Research" },
                { label: "Year", value: yearLabel, mono: true },
                ...(pageCountLabel ? [{ label: "Extent", value: pageCountLabel, mono: true }] : []),
                { label: "Size", value: sizeLabel, mono: true },
              ]}
            />
          </div>
        }
        body={
          <>
            <BezelCard>
              <H2 index="01">Abstract &amp; overview</H2>
              <div className="mt-4">
                <Para>
                  {r.description
                    ? r.description
                    : `This ${(r.resourceType ?? "resource").toLowerCase()} is archived in the InsightNest scholarly library for research reference and study. Export the formatted citation below when referencing this source.`}
                </Para>
              </div>
            </BezelCard>

            {/* Inline Document Preview Card */}
            <BezelCard innerClassName="p-6 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-3.5">
                <div className="flex items-center gap-2">
                  <Eye className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                  <h2 className="serif text-xl font-medium tracking-tight text-[var(--ink)]">
                    Inline document preview
                  </h2>
                </div>
                {previewUrl && (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 py-1 text-xs font-semibold text-[var(--oxford)] hover:border-[var(--rule-strong)]"
                  >
                    <span>Open full viewer</span>
                    <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                  </a>
                )}
              </div>

              <div className="mt-4">
                {r.publicAccess === false && !session.signedIn ? (
                  <div className="rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] px-6 py-10 text-center">
                    <Lock className="mx-auto h-5 w-5 text-[var(--oxford)]" strokeWidth={1.75} />
                    <p className="mt-2.5 text-sm font-medium text-[var(--ink)]">
                      Members-only document preview
                    </p>
                    <p className="mt-1 text-xs text-[var(--ink-soft)]">
                      Sign in with your InsightNest account to inspect and download this source.
                    </p>
                    <div className="mt-4 flex justify-center">
                      <PillLink href={`#/login?next=/resources/${r.id}`} variant="accent">
                        Sign in to preview
                      </PillLink>
                    </div>
                  </div>
                ) : previewLoading ? (
                  <div className="flex h-64 items-center justify-center rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] text-xs font-mono text-[var(--ink-faint)]">
                    Loading document preview...
                  </div>
                ) : isPdfPreviewable && previewUrl && !previewUnavailable ? (
                  <iframe
                    title={`Inline preview of ${r.title}`}
                    src={previewUrl}
                    className="h-[520px] w-full rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)]"
                  />
                ) : isTextPreviewable && previewText != null ? (
                  ext === "csv" && csvTable && csvTable.headers.length > 0 ? (
                    <div className="space-y-2">
                      <div className="ledger-scroll max-h-[420px] overflow-auto rounded-2xl border border-[var(--rule)] bg-[var(--paper)]">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead className="sticky top-0 bg-[var(--paper-deep)]">
                            <tr className="border-b border-[var(--rule-strong)]">
                              {csvTable.headers.map((h, hIdx) => (
                                <th
                                  key={hIdx}
                                  className="px-3 py-2 font-mono font-semibold text-[var(--ink)] whitespace-nowrap"
                                >
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--rule)]">
                            {csvTable.rows.map((row, rIdx) => (
                              <tr key={rIdx} className="hover:bg-[var(--paper-deep)]/45">
                                {csvTable.headers.map((_, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="px-3 py-2 font-mono text-[var(--ink-soft)] whitespace-nowrap"
                                  >
                                    {row[cIdx] ?? ""}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p className="font-mono text-[11px] text-[var(--ink-faint)]">
                        Showing first {csvTable.rows.length} dataset rows · Download full CSV ({sizeLabel}) for complete analysis.
                      </p>
                    </div>
                  ) : ext === "md" ? (
                    <div className="max-h-[480px] overflow-y-auto rounded-2xl border border-[var(--rule)] bg-[var(--paper)] p-5">
                      <ScholarlyMarkdown content={previewText} />
                    </div>
                  ) : (
                    <pre className="ledger-scroll max-h-[440px] overflow-auto rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] p-4 font-mono text-xs leading-relaxed text-[var(--ink)] whitespace-pre-wrap break-words">
                      {previewText}
                    </pre>
                  )
                ) : (
                  <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--rule)] bg-[var(--paper-deep)] px-6 py-10 text-center">
                    <FileArchive className="h-6 w-6 text-[var(--oxford)]" strokeWidth={1.75} />
                    <div>
                      <div className="text-sm font-semibold text-[var(--ink)]">
                        {r.fileName ?? r.title}
                      </div>
                      <div className="mt-1 font-mono text-xs text-[var(--ink-faint)]">
                        {r.resourceType ?? "ARCHIVE"} · {sizeLabel}
                      </div>
                    </div>
                    <PillButton
                      variant="primary"
                      withIcon={false}
                      disabled={downloading}
                      onClick={handleDownload}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {downloading ? "Downloading..." : "Download source file"}
                      </span>
                    </PillButton>
                  </div>
                )}
              </div>
            </BezelCard>

            {/* Scholarly Citation Block */}
            <section className="space-y-2.5">
              <h2 className="serif px-1 text-xl font-medium text-[var(--ink)]">
                Cite this source
              </h2>
              <CitationBlock
                title={r.title}
                authors={r.author ?? "InsightNest Archive"}
                year={r.year ?? undefined}
                venue={
                  r.field
                    ? `InsightNest Academic Library (${r.field})`
                    : "InsightNest Academic Library"
                }
                refCode={refCode}
                url={
                  typeof window !== "undefined"
                    ? `${window.location.origin}${window.location.pathname}#/resources/${r.id}`
                    : undefined
                }
              />
            </section>

            {/* Provenance */}
            <BezelCard>
              <H2 index="03">Archive provenance</H2>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <Para>
                  Catalogued on <span className="font-mono">{safeCatalogDate(r.createdAt)}</span>
                  {r.uploader ? (
                    <>
                      {" "}
                      by{" "}
                      <a
                        href={`#/profile/${r.uploader.id}`}
                        className="font-semibold text-[var(--oxford)] hover:underline"
                      >
                        {r.uploader.fullName}
                      </a>
                    </>
                  ) : null}
                  {r.fileName ? ` (${r.fileName})` : ""}.
                </Para>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--oxblood)_35%,var(--rule))] px-3.5 py-1.5 text-xs font-semibold text-[var(--oxblood)] hover:bg-[color-mix(in_srgb,var(--oxblood)_10%,var(--paper-raised))]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Delete resource</span>
                  </button>
                )}
              </div>
            </BezelCard>
          </>
        }
        rail={
          <>
            <BezelCard innerClassName="p-6">
              <div className="border-b border-[var(--rule)] pb-3 text-xs font-semibold text-[var(--oxford)]">
                Actions
              </div>
              <div className="mt-4 space-y-3">
                <PillButton
                  variant="accent"
                  withIcon={false}
                  disabled={downloading}
                  onClick={handleDownload}
                  className="w-full justify-center"
                >
                  <span className="inline-flex items-center gap-2">
                    <Download className="h-4 w-4" strokeWidth={1.75} />
                    {downloading ? "Downloading..." : `Download file (${sizeLabel})`}
                  </span>
                </PillButton>

                <PillButton
                  variant="primary"
                  withIcon={false}
                  onClick={handleSaveToggle}
                  className="w-full justify-center"
                >
                  <span className="inline-flex items-center gap-2">
                    <Bookmark
                      className="h-4 w-4"
                      strokeWidth={1.75}
                      fill={saved ? "currentColor" : "none"}
                    />
                    {saved ? "Saved in library" : "Save resource"}
                  </span>
                </PillButton>

                <PillLink
                  href={librarianHref}
                  variant="ghost"
                  className="w-full justify-center"
                >
                  <span className="inline-flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.75} />
                    Ask Librarian about this source
                  </span>
                </PillLink>
              </div>
            </BezelCard>

            <BezelCard innerClassName="p-6">
              <div className="border-b border-[var(--rule)] pb-3 text-xs font-semibold text-[var(--ink-faint)]">
                Bibliographic record
              </div>
              <div className="mt-2">
                <DataList
                  rows={[
                    { k: "Reference", v: <span className="font-mono">{refCode}</span> },
                    { k: "Format", v: r.resourceType ?? "PAPER" },
                    { k: "Author", v: r.author ?? "InsightNest Library" },
                    { k: "Year", v: <span className="font-mono">{yearLabel}</span> },
                    { k: "Field", v: r.field ?? "General" },
                    { k: "File size", v: <span className="font-mono">{sizeLabel}</span> },
                    ...(pageCountLabel
                      ? [{ k: "Extent", v: <span className="font-mono">{pageCountLabel}</span> }]
                      : []),
                    {
                      k: "Access",
                      v: r.publicAccess === false ? "Signed-in members" : "Open public access",
                    },
                  ]}
                />
              </div>
            </BezelCard>
          </>
        }
      />

      <Confirm
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        onConfirm={handleDeleteResource}
        title="Remove resource from archive?"
        body="This library record and its uploaded file will be permanently removed."
        confirmLabel="Delete resource"
        danger
      />
    </>
  );
}
