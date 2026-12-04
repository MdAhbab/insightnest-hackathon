import { useState } from "react";
import { Compass, Search } from "lucide-react";
import { BezelCard, PillButton, PillLink } from "../components/DesignPrimitives";

export default function NotFound() {
  const [query, setQuery] = useState("");

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim();
    window.location.hash = cleaned ? `#/explore?q=${encodeURIComponent(cleaned)}` : "#/explore";
  };

  return (
    <main className="relative z-[1] mx-auto max-w-[1280px] px-4 pt-28 pb-24 text-[var(--ink)] sm:px-8">
      <div className="mx-auto max-w-3xl">
        <BezelCard innerClassName="surface-academic-aura px-5 py-10 text-center sm:px-12 sm:py-16">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3.5 py-1.5 font-mono text-xs font-semibold text-[var(--oxford)]">
            <Compass className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>404 · Uncatalogued Address</span>
          </div>

          <div
            aria-hidden="true"
            className="mt-5 font-mono text-5xl font-semibold tracking-tight text-[var(--oxford)]/85 tabular-nums sm:text-7xl"
          >
            404
          </div>

          <h1 className="editorial-display mx-auto mt-3 max-w-[20ch] text-3xl text-[var(--ink)] sm:text-4xl">
            We could not locate that page in the archive
          </h1>

          <p className="mx-auto mt-3 max-w-[48ch] text-sm leading-relaxed text-[var(--ink-soft)] sm:text-base">
            The address may have moved or been retired. Search the unified academic catalogue below or jump directly to a primary directory.
          </p>

          <form
            onSubmit={handleSearch}
            className="mx-auto mt-7 max-w-xl rounded-2xl bg-[var(--bezel-shell)] p-1.5 shadow-[inset_0_0_0_1px_var(--rule)] focus-within:shadow-[inset_0_0_0_1.5px_var(--oxford)] sm:rounded-full"
          >
            <div className="flex items-center gap-2 rounded-xl bg-[var(--paper-raised)] py-1 pl-3 pr-1 shadow-[var(--bezel-shadow)] sm:rounded-full sm:py-1.5 sm:pl-4 sm:pr-1.5">
              <Search
                className="h-4 w-4 shrink-0 text-[var(--ink-faint)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <label htmlFor="notfound-recovery-search" className="sr-only">
                Search universities, programmes, labs, or scholarships
              </label>
              <input
                id="notfound-recovery-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search universities, programmes, labs..."
                className="min-h-10 min-w-0 flex-1 bg-transparent text-[16px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:outline-none sm:text-sm"
              />
              <PillButton
                type="submit"
                variant="accent"
                withIcon={false}
                className="shrink-0 !px-3.5 !py-2.5 !text-xs sm:!px-5"
              >
                Search
              </PillButton>
            </div>
          </form>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <PillLink href="#/" variant="primary">
              Return home
            </PillLink>
            <PillLink href="#/explore" variant="ghost">
              Explore catalogue
            </PillLink>
            <PillLink href="#/programs" variant="ghost">
              Browse programmes
            </PillLink>
          </div>
        </BezelCard>
      </div>
    </main>
  );
}
