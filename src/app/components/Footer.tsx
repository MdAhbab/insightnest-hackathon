const EXPLORE_LINKS = [
  { href: "#/explore", label: "Explore" },
  { href: "#/universities", label: "Universities" },
  { href: "#/programs", label: "Programs" },
  { href: "#/faculty", label: "Faculty" },
  { href: "#/research", label: "Research Projects" },
  { href: "#/funding", label: "Research Funding" },
] as const;

const RESOURCE_LINKS = [
  { href: "#/scholarships", label: "Scholarships" },
  { href: "#/publishing", label: "Publishing Studio" },
  { href: "#/blogs", label: "Academic Blogs" },
  { href: "#/forums", label: "Forums" },
  { href: "#/webinars", label: "Webinars" },
  { href: "#/resources", label: "Library" },
  { href: "#/ai", label: "AI Advisors" },
  { href: "#/digest", label: "Deadline Digest" },
] as const;

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-24 border-t border-[var(--rule)]">
      <div className="mx-auto max-w-[1280px] px-5 py-16 sm:px-8">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-6">
            <a
              href="#/"
              aria-label="InsightNest Home"
              className="group inline-flex items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--oxford)]"
            >
              <span className="text-[17px] font-bold tracking-[-0.03em] text-[var(--ink)] transition-opacity duration-200 group-hover:opacity-85">
                Insight<span className="font-semibold text-[var(--oxford)]">Nest</span>
              </span>
            </a>

            <p className="mt-4 max-w-[42ch] text-sm leading-relaxed text-[var(--ink-soft)]">
              Discover universities and scholarships, connect with faculty supervisors, fund open
              research, and plan your next publication in one calm academic workspace.
            </p>
          </div>

          <div className="md:col-span-3">
            <h2 className="text-sm font-semibold tracking-normal text-[var(--ink)]">Explore</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--ink-soft)]">
              {EXPLORE_LINKS.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    className="transition-colors duration-200 hover:text-[var(--oxford)]"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-3">
            <h2 className="text-sm font-semibold tracking-normal text-[var(--ink)]">
              Resources &amp; Plans
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--ink-soft)]">
              {RESOURCE_LINKS.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    className="transition-colors duration-200 hover:text-[var(--oxford)]"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-14 flex flex-col gap-4 border-t border-[var(--rule)] pt-6 text-[13px] text-[var(--ink-faint)] sm:flex-row sm:items-center sm:justify-between">
          <span>© {year} InsightNest. All rights reserved.</span>
          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-6">
            <a href="#/contact" className="transition-colors duration-200 hover:text-[var(--ink)]">
              Contact
            </a>
            <a href="#/faq" className="transition-colors duration-200 hover:text-[var(--ink)]">
              FAQ
            </a>
            <a href="#/pricing" className="transition-colors duration-200 hover:text-[var(--ink)]">
              Pricing
            </a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
