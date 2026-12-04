import { useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  ChevronDown,
  LayoutGrid,
  LogOut,
  MessageSquare,
} from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import { getAcademicInitials } from "./AcademicPrimitives";
import { useSession, roleHome } from "../providers/SessionProvider";
import { useSubscription } from "../providers/SubscriptionProvider";
import { messagesUnreadCount, notificationsList } from "../api/endpoints";
import { PROTOTYPE_MODE, resetPrototype } from "../api/prototype";

const PRIMARY_LINKS = [
  { to: "#/explore", label: "Explore" },
  { to: "#/universities", label: "Universities" },
  { to: "#/faculty", label: "Faculty" },
  { to: "#/funding", label: "Funding" },
  { to: "#/publishing", label: "Publish" },
] as const;

const MORE_GRID_LINKS = [
  { to: "#/blogs", label: "Academic Blogs", note: "Lab notes and scholarly essays" },
  { to: "#/research", label: "Research Projects", note: "Open labs and active positions" },
  { to: "#/programs", label: "Programs", note: "Graduate and degree catalogue" },
  { to: "#/scholarships", label: "Scholarships", note: "Fellowships and tuition awards" },
  { to: "#/forums", label: "Forums", note: "Peer Q&A and methodology" },
  { to: "#/webinars", label: "Webinars", note: "Live sessions and office hours" },
  { to: "#/resources", label: "Library", note: "Papers, guides, and datasets" },
  { to: "#/ai", label: "AI Advisors", note: "Counsellor, matchmaker, and tools" },
] as const;

const MORE_FOOTER_LINK = {
  to: "#/pricing",
  label: "Plans & Pricing",
  note: "Scholar, Researcher Pro, and institutional plans",
} as const;

const ALL_MORE_LINKS = [...MORE_GRID_LINKS, MORE_FOOTER_LINK] as const;

export function NavBar() {
  const { session, logout } = useSession();
  const { isPro } = useSubscription();
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [hash, setHash] = useState(window.location.hash);
  const [msgUnread, setMsgUnread] = useState(0);
  const [notifUnread, setNotifUnread] = useState(0);

  const moreRef = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const focusFirstMoreRef = useRef(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  const home = roleHome(session.role);
  const avatarMonogram = session.name
    ? getAcademicInitials(session.name)
    : session.initial || "IN";

  const isActive = (to: string) =>
    to === "#/"
      ? hash === "" || hash === "#/"
      : hash === to || hash.startsWith(`${to}/`) || hash.startsWith(`${to}?`);

  const isMoreActive = ALL_MORE_LINKS.some((item) => isActive(item.to));

  useEffect(() => {
    const onHash = () => {
      setHash(window.location.hash);
      setOpen(false);
      setAccountOpen(false);
      setMoreOpen(false);
    };
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!accountRef.current?.contains(target)) setAccountOpen(false);
      if (!moreRef.current?.contains(target)) setMoreOpen(false);
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (moreOpen) {
        setMoreOpen(false);
        moreButton.current?.focus();
      } else if (accountOpen) {
        setAccountOpen(false);
        accountButton.current?.focus();
      } else if (open) {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener("hashchange", onHash);
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [accountOpen, open, moreOpen]);

  useEffect(() => {
    if (!moreOpen || !focusFirstMoreRef.current) return;
    focusFirstMoreRef.current = false;
    moreMenuRef.current?.querySelector<HTMLAnchorElement>("a[href]")?.focus();
  }, [moreOpen]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => {
    let cancelled = false;
    if (!session.signedIn) {
      setMsgUnread(0);
      setNotifUnread(0);
      return;
    }
    Promise.all([messagesUnreadCount(), notificationsList({ page: 0, size: 50 })])
      .then(([messages, notifications]) => {
        if (!cancelled) {
          setMsgUnread(messages);
          setNotifUnread(notifications.content.filter((n) => !n.readAt).length);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [session.signedIn, hash]);

  const handleMoreMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = moreMenuRef.current?.querySelectorAll<HTMLAnchorElement>("a[href]");
    if (!items || items.length === 0) return;
    const list = Array.from(items);
    const idx = list.indexOf(document.activeElement as HTMLAnchorElement);

    if (e.key === "ArrowDown") {
      e.preventDefault();
      list[(idx + 1) % list.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      list[(idx - 1 + list.length) % list.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      list[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      list[list.length - 1]?.focus();
    }
  };

  const handleSignOutAndSwitch = async () => {
    await logout();
    setAccountOpen(false);
    setOpen(false);
    window.location.hash = "#/login";
  };

  const accountLinks = [
    ...(session.role === "Funder"
      ? [
          { label: "Funder Portal", to: "#/funder", badge: 0 },
          { label: "Browse Campaigns", to: "#/funding", badge: 0 },
          { label: "Dashboard", to: "#/dashboard", badge: notifUnread },
        ]
      : [{ label: "Dashboard", to: home, badge: notifUnread }]),
    ...(session.role === "Faculty" && session.user?.id
      ? [{ label: "My Faculty Hub", to: `#/faculty/${session.user.id}`, badge: 0 }]
      : []),
    { label: "Profile", to: "#/profile/me", badge: 0 },
    { label: "Messages", to: "#/messages", badge: msgUnread },
    { label: "Publishing", to: "#/publishing", badge: 0 },
    { label: "Plans & Perks", to: "#/pricing", badge: 0 },
    { label: "Settings", to: "#/settings", badge: 0 },
  ];

  const desktopLinkClass = (active: boolean) =>
    `inline-flex h-9 items-center whitespace-nowrap rounded-full px-3.5 text-[13.5px] transition-all duration-300 ease-[var(--ease-fluid)] motion-reduce:transition-none ${
      active
        ? "bg-[var(--paper-elevated)] font-semibold text-[var(--ink)] ring-1 ring-[var(--rule-strong)] shadow-2xs"
        : "font-medium text-[var(--ink-soft)] hover:bg-[var(--paper-deep)]/65 hover:text-[var(--ink)]"
    }`;

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-40 h-20"
        style={{
          background: "linear-gradient(to bottom, var(--paper) 28%, transparent 100%)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
          maskImage: "linear-gradient(to bottom, black 38%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, black 38%, transparent 100%)",
        }}
      />

      <header className="fixed inset-x-0 top-4 z-50 px-4">
        <div
          className="nav-glass-island mx-auto flex h-[60px] max-w-[1280px] items-center justify-between gap-2 rounded-full border border-[var(--rule)] px-4 sm:px-5"
          style={{
            background: "var(--nav-glass)",
            backdropFilter: "blur(18px) saturate(160%)",
            WebkitBackdropFilter: "blur(18px) saturate(160%)",
            boxShadow: "var(--nav-shadow), var(--bezel-inner-highlight)",
          }}
        >
          {/* Brand mark */}
          <a
            href="#/"
            aria-label="InsightNest Home"
            className="group inline-flex shrink-0 items-center rounded-full px-1.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--oxford)]"
          >
            <span className="text-[16px] font-bold tracking-[-0.03em] text-[var(--ink)] transition-opacity duration-200 group-hover:opacity-85">
              Insight<span className="font-semibold text-[var(--oxford)]">Nest</span>
            </span>
          </a>

          {/* Desktop single-line navigation: 5 primary links + 1 More menu */}
          <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
            {PRIMARY_LINKS.map((link) => {
              const active = isActive(link.to);
              return (
                <a
                  key={link.to}
                  href={link.to}
                  aria-current={active ? "page" : undefined}
                  className={desktopLinkClass(active)}
                >
                  {link.label}
                </a>
              );
            })}

            <div ref={moreRef} className="relative">
              <button
                ref={moreButton}
                type="button"
                onClick={() => {
                  setMoreOpen((v) => !v);
                  setAccountOpen(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" && !moreOpen) {
                    e.preventDefault();
                    focusFirstMoreRef.current = true;
                    setMoreOpen(true);
                    setAccountOpen(false);
                  }
                }}
                aria-expanded={moreOpen}
                aria-controls="more-navigation"
                aria-haspopup="true"
                className={`${desktopLinkClass(isMoreActive)} gap-1.5`}
              >
                <span>More</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform duration-300 ease-[var(--ease-fluid)] motion-reduce:transition-none ${
                    moreOpen ? "rotate-180" : ""
                  }`}
                  strokeWidth={1.65}
                  aria-hidden="true"
                />
              </button>

              {moreOpen && (
                <div
                  id="more-navigation"
                  ref={moreMenuRef}
                  onKeyDown={handleMoreMenuKeyDown}
                  className="absolute left-1/2 top-full mt-3 w-[min(34rem,90vw)] -translate-x-1/2"
                >
                  <div
                    className="nav-popover-enter rounded-[24px] border border-[var(--rule-strong)] bg-[var(--paper)] p-1.5"
                    style={{ boxShadow: "var(--nav-shadow)" }}
                  >
                    <div className="rounded-[18px] bg-[var(--paper-elevated)] p-2">
                      <div className="grid grid-cols-2 gap-1">
                        {MORE_GRID_LINKS.map((item) => {
                          const active = isActive(item.to);
                          return (
                            <a
                              key={item.to}
                              href={item.to}
                              aria-current={active ? "page" : undefined}
                              onClick={() => setMoreOpen(false)}
                              className={`group flex items-start justify-between gap-2 rounded-xl px-3.5 py-2.5 transition-colors duration-200 ${
                                active
                                  ? "bg-[var(--paper-deep)] ring-1 ring-[var(--rule)]"
                                  : "hover:bg-[var(--paper-deep)]/70"
                              }`}
                            >
                              <div className="min-w-0">
                                <div
                                  className={`text-[13.5px] leading-snug ${
                                    active
                                      ? "font-semibold text-[var(--ink)]"
                                      : "font-medium text-[var(--ink)] group-hover:text-[var(--oxford)]"
                                  }`}
                                >
                                  {item.label}
                                </div>
                                <div className="mt-0.5 text-xs leading-snug text-[var(--ink-soft)]">
                                  {item.note}
                                </div>
                              </div>
                              <ArrowUpRight
                                className={`mt-0.5 h-3.5 w-3.5 shrink-0 transition-transform duration-300 ease-[var(--ease-fluid)] group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none ${
                                  active ? "text-[var(--oxford)]" : "text-[var(--ink-faint)]"
                                }`}
                                strokeWidth={1.65}
                                aria-hidden="true"
                              />
                            </a>
                          );
                        })}
                      </div>

                      <div className="mt-1.5 border-t border-[var(--rule)] pt-1.5">
                        <a
                          href={MORE_FOOTER_LINK.to}
                          aria-current={isActive(MORE_FOOTER_LINK.to) ? "page" : undefined}
                          onClick={() => setMoreOpen(false)}
                          className={`group flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 transition-colors duration-200 ${
                            isActive(MORE_FOOTER_LINK.to)
                              ? "bg-[var(--paper-deep)] ring-1 ring-[var(--rule)]"
                              : "hover:bg-[var(--paper-deep)]/70"
                          }`}
                        >
                          <div>
                            <div className="text-[13.5px] font-semibold text-[var(--ink)] group-hover:text-[var(--oxford)]">
                              {MORE_FOOTER_LINK.label}
                            </div>
                            <div className="text-xs text-[var(--ink-soft)]">
                              {MORE_FOOTER_LINK.note}
                            </div>
                          </div>
                          <ArrowRight
                            className="h-4 w-4 shrink-0 text-[var(--oxford)] transition-transform duration-300 ease-[var(--ease-fluid)] group-hover:translate-x-0.5 motion-reduce:transition-none"
                            strokeWidth={1.65}
                            aria-hidden="true"
                          />
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Compact right cluster */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {PROTOTYPE_MODE && (
              <a
                href="#/workspace"
                className="hidden h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] px-3 text-[13px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--rule-strong)] hover:bg-[var(--paper-deep)] xl:inline-flex"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[var(--oxford)]" strokeWidth={1.65} aria-hidden="true" />
                <span>Workspace</span>
              </a>
            )}

            {session.signedIn ? (
              <>
                <a
                  href={home}
                  aria-label={`${session.role} portal`}
                  className="hidden h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold text-white transition-all duration-300 ease-[var(--ease-fluid)] hover:opacity-95 active:scale-[0.98] motion-reduce:transition-none sm:inline-flex"
                  style={{
                    background: "var(--cta-gradient)",
                    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.22)",
                  }}
                >
                  <span>{session.role === "Funder" ? "Funder Portal" : "Portal"}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.65} aria-hidden="true" />
                </a>

                {/* Direct Messages icon with numeric unread badge on both mobile & desktop */}
                <a
                  href="#/messages"
                  aria-label={`Messages${msgUnread > 0 ? `, ${msgUnread} unread` : ""}`}
                  className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] text-[var(--ink-soft)] transition-all duration-300 ease-[var(--ease-fluid)] hover:border-[var(--rule-strong)] hover:bg-[var(--paper-deep)] hover:text-[var(--ink)] active:scale-95 motion-reduce:transition-none"
                >
                  <MessageSquare className="h-4 w-4 shrink-0" strokeWidth={1.65} aria-hidden="true" />
                  {msgUnread > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full px-1 py-0.5 font-mono text-[10px] font-semibold leading-none text-white tabular-nums ring-2 ring-[var(--paper-raised)]"
                      style={{ background: "var(--cta-gradient)" }}
                    >
                      {msgUnread > 99 ? "99+" : msgUnread}
                    </span>
                  )}
                </a>

                <div ref={accountRef} className="relative">
                  <button
                    ref={accountButton}
                    type="button"
                    onClick={() => {
                      setAccountOpen((v) => !v);
                      setOpen(false);
                      setMoreOpen(false);
                    }}
                    aria-label="Open account menu"
                    aria-expanded={accountOpen}
                    aria-controls="account-navigation"
                    aria-haspopup="true"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] pl-1 pr-2.5 text-[13px] text-[var(--ink)] transition-all duration-300 ease-[var(--ease-fluid)] hover:border-[var(--rule-strong)] hover:bg-[var(--paper-deep)] active:scale-[0.98] motion-reduce:transition-none"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--oxford)_12%,var(--paper-deep))] font-mono text-[11px] font-semibold tracking-tight text-[var(--oxford)]">
                      {avatarMonogram}
                    </span>
                    {isPro && (
                      <span className="hidden rounded-full bg-[color-mix(in_srgb,var(--oxford)_13%,var(--paper-deep))] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--oxford)] sm:inline-block">
                        Pro
                      </span>
                    )}
                    <ChevronDown
                      className={`h-3.5 w-3.5 shrink-0 text-[var(--ink-soft)] transition-transform duration-300 ease-[var(--ease-fluid)] motion-reduce:transition-none ${
                        accountOpen ? "rotate-180" : ""
                      }`}
                      strokeWidth={1.65}
                      aria-hidden="true"
                    />
                  </button>

                  {accountOpen && (
                    <div
                      id="account-navigation"
                      className="nav-popover-enter fixed inset-x-4 top-[74px] z-50 max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-[22px] border border-[var(--rule-strong)] bg-[var(--paper)] p-1.5 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-3 sm:w-[20rem]"
                      style={{ boxShadow: "var(--nav-shadow)" }}
                    >
                      <div className="rounded-[16px] bg-[var(--paper-elevated)] p-1.5">
                        <div className="border-b border-[var(--rule)] px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center rounded-full bg-[var(--paper-deep)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--oxford)]">
                              {session.role}
                            </span>
                            {isPro && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--oxford)_32%,var(--rule))] bg-[color-mix(in_srgb,var(--oxford)_11%,var(--paper-raised))] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--oxford)]">
                                <Award className="h-3 w-3" strokeWidth={1.85} aria-hidden="true" />
                                <span>Pro</span>
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 truncate text-sm font-semibold text-[var(--ink)]">
                            {session.name}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[11.5px] text-[var(--ink-faint)]">
                            {session.email}
                          </div>
                        </div>

                        <nav aria-label="Account navigation" className="py-1">
                          {accountLinks.map((link) => {
                            const active = isActive(link.to);
                            return (
                              <a
                                key={link.to}
                                href={link.to}
                                aria-current={active ? "page" : undefined}
                                onClick={() => setAccountOpen(false)}
                                className={`flex h-9 items-center justify-between rounded-xl px-3 text-[13.5px] transition-colors ${
                                  active
                                    ? "bg-[var(--paper-deep)] font-semibold text-[var(--ink)]"
                                    : "font-medium text-[var(--ink-soft)] hover:bg-[var(--paper-deep)]/70 hover:text-[var(--ink)]"
                                }`}
                              >
                                <span>{link.label}</span>
                                {link.badge > 0 && (
                                  <span
                                    className="inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums"
                                    style={{ background: "var(--cta-gradient)" }}
                                  >
                                    {link.badge}
                                  </span>
                                )}
                              </a>
                            );
                          })}
                        </nav>

                        <div className="border-t border-[var(--rule)] pt-1">
                          <button
                            type="button"
                            onClick={() => void handleSignOutAndSwitch()}
                            className="flex min-h-9 w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13.5px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--paper-deep)] hover:text-[var(--oxford)]"
                          >
                            <LogOut className="h-3.5 w-3.5 shrink-0 text-[var(--oxford)]" strokeWidth={1.65} aria-hidden="true" />
                            <span>Sign out / Switch account</span>
                          </button>

                          {PROTOTYPE_MODE && (
                            <button
                              type="button"
                              onClick={resetPrototype}
                              className="flex h-8 w-full items-center rounded-xl px-3 text-left text-xs text-[var(--ink-faint)] transition-colors hover:bg-[var(--paper-deep)] hover:text-[var(--ink)]"
                            >
                              Reset demo data
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <a
                  href="#/login"
                  className="hidden h-9 items-center whitespace-nowrap rounded-full px-3 text-[13.5px] font-medium text-[var(--ink-soft)] transition-colors duration-200 hover:bg-[var(--paper-deep)]/70 hover:text-[var(--ink)] sm:inline-flex"
                >
                  Sign in
                </a>
                <a
                  href="#/register"
                  className="hidden h-9 items-center whitespace-nowrap rounded-full px-4 text-[13.5px] font-semibold text-white transition-all duration-300 ease-[var(--ease-fluid)] hover:opacity-95 active:scale-[0.98] motion-reduce:transition-none sm:inline-flex"
                  style={{
                    background: "var(--cta-gradient)",
                    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.22)",
                  }}
                >
                  Get started
                </a>
              </>
            )}

            <ThemeToggle />

            {/* Morphing hamburger -> X button for tablet & mobile (< 1024px) */}
            <button
              ref={menuButton}
              type="button"
              onClick={() => {
                setOpen((v) => !v);
                setAccountOpen(false);
                setMoreOpen(false);
              }}
              aria-label={open ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={open}
              aria-controls="mobile-navigation"
              className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--paper-raised)] text-[var(--ink)] transition-colors hover:border-[var(--rule-strong)] hover:bg-[var(--paper-deep)] active:scale-95 lg:hidden"
            >
              <span className="relative flex h-4 w-4 items-center justify-center" aria-hidden="true">
                <span
                  className={`absolute h-[1.5px] w-4 rounded-full bg-current transition-transform duration-500 ease-[var(--ease-fluid)] motion-reduce:transition-none ${
                    open ? "translate-y-0 rotate-45" : "-translate-y-[3.5px] rotate-0"
                  }`}
                />
                <span
                  className={`absolute h-[1.5px] w-4 rounded-full bg-current transition-transform duration-500 ease-[var(--ease-fluid)] motion-reduce:transition-none ${
                    open ? "translate-y-0 -rotate-45" : "translate-y-[3.5px] rotate-0"
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Frosted full-screen / sheet drawer (< 1024px) with staggered reveal */}
      {open && (
        <div
          id="mobile-navigation"
          className="nav-drawer-backdrop fixed inset-0 z-40 min-h-[100dvh] overflow-y-auto px-5 pb-12 pt-24 lg:hidden"
          style={{
            background: "color-mix(in srgb, var(--paper) 94%, transparent)",
            backdropFilter: "blur(24px) saturate(160%)",
            WebkitBackdropFilter: "blur(24px) saturate(160%)",
          }}
        >
          <nav aria-label="Mobile navigation" className="mx-auto max-w-[640px] space-y-8">
            <div className="space-y-1.5">
              <div className="px-2 pb-1 text-xs font-medium text-[var(--ink-faint)]">Primary</div>
              {PRIMARY_LINKS.map((link, idx) => {
                const active = isActive(link.to);
                return (
                  <a
                    key={link.to}
                    href={link.to}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    style={{ "--stagger-i": idx } as CSSProperties}
                    className={`nav-stagger-item flex min-h-12 items-center justify-between rounded-2xl px-4 py-3 text-lg transition-colors ${
                      active
                        ? "bg-[var(--paper-elevated)] font-semibold text-[var(--ink)] ring-1 ring-[var(--rule-strong)]"
                        : "font-medium text-[var(--ink)] hover:bg-[var(--paper-raised)]"
                    }`}
                  >
                    <span>{link.label}</span>
                    <ArrowRight
                      className={`h-4 w-4 shrink-0 ${active ? "text-[var(--oxford)]" : "text-[var(--ink-faint)]"}`}
                      strokeWidth={1.65}
                      aria-hidden="true"
                    />
                  </a>
                );
              })}
            </div>

            <div className="space-y-2">
              <div className="px-2 pb-1 text-xs font-medium text-[var(--ink-faint)]">More</div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {MORE_GRID_LINKS.map((link, idx) => {
                  const active = isActive(link.to);
                  return (
                    <a
                      key={link.to}
                      href={link.to}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      style={{ "--stagger-i": PRIMARY_LINKS.length + idx } as CSSProperties}
                      className={`nav-stagger-item flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 transition-colors ${
                        active
                          ? "border-[var(--rule-strong)] bg-[var(--paper-elevated)] font-semibold text-[var(--ink)]"
                          : "border-[var(--rule)] bg-[var(--paper-raised)]/85 font-medium text-[var(--ink)] hover:bg-[var(--paper-raised)]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm">{link.label}</div>
                        <div className="mt-0.5 truncate text-xs font-normal text-[var(--ink-soft)]">
                          {link.note}
                        </div>
                      </div>
                      <ArrowUpRight
                        className="h-3.5 w-3.5 shrink-0 text-[var(--ink-faint)]"
                        strokeWidth={1.65}
                        aria-hidden="true"
                      />
                    </a>
                  );
                })}
              </div>
              <a
                href={MORE_FOOTER_LINK.to}
                aria-current={isActive(MORE_FOOTER_LINK.to) ? "page" : undefined}
                onClick={() => setOpen(false)}
                style={{ "--stagger-i": PRIMARY_LINKS.length + MORE_GRID_LINKS.length } as CSSProperties}
                className={`nav-stagger-item flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition-colors ${
                  isActive(MORE_FOOTER_LINK.to)
                    ? "border-[var(--rule-strong)] bg-[var(--paper-elevated)] font-semibold text-[var(--ink)]"
                    : "border-[var(--rule)] bg-[var(--paper-raised)]/85 font-medium text-[var(--ink)] hover:bg-[var(--paper-raised)]"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{MORE_FOOTER_LINK.label}</div>
                  <div className="mt-0.5 text-xs font-normal text-[var(--ink-soft)]">
                    {MORE_FOOTER_LINK.note}
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-[var(--oxford)]"
                  strokeWidth={1.65}
                  aria-hidden="true"
                />
              </a>
            </div>

            <div
              style={{ "--stagger-i": PRIMARY_LINKS.length + ALL_MORE_LINKS.length } as CSSProperties}
              className="nav-stagger-item flex flex-wrap items-center gap-3 border-t border-[var(--rule)] pt-6"
            >
              {session.signedIn ? (
                <>
                  <a
                    href={home}
                    onClick={() => setOpen(false)}
                    className="inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold text-white transition-opacity hover:opacity-95"
                    style={{ background: "var(--cta-gradient)" }}
                  >
                    <span>{session.role === "Funder" ? "Funder Portal" : "Portal"}</span>
                    <ArrowUpRight className="h-4 w-4" strokeWidth={1.65} aria-hidden="true" />
                  </a>
                  {session.role === "Funder" && (
                    <a
                      href="#/funding"
                      onClick={() => setOpen(false)}
                      className="inline-flex h-11 items-center gap-2 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-5 text-sm font-semibold text-[var(--ink)]"
                    >
                      <span>Browse Campaigns</span>
                    </a>
                  )}
                  <a
                    href="#/messages"
                    onClick={() => setOpen(false)}
                    className="inline-flex h-11 items-center gap-2 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-5 text-sm font-semibold text-[var(--ink)]"
                  >
                    <MessageSquare className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.65} aria-hidden="true" />
                    <span>Messages</span>
                    {msgUnread > 0 && (
                      <span
                        className="inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums"
                        style={{ background: "var(--cta-gradient)" }}
                      >
                        {msgUnread}
                      </span>
                    )}
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleSignOutAndSwitch()}
                    className="inline-flex h-11 items-center gap-2 rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--oxford)] hover:text-[var(--oxford)]"
                  >
                    <LogOut className="h-4 w-4 text-[var(--oxford)]" strokeWidth={1.65} aria-hidden="true" />
                    <span>Sign out / Switch account</span>
                  </button>
                </>
              ) : (
                <>
                  <a
                    href="#/register"
                    onClick={() => setOpen(false)}
                    className="inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold text-white transition-opacity hover:opacity-95"
                    style={{ background: "var(--cta-gradient)" }}
                  >
                    <span>Get started</span>
                    <ArrowRight className="h-4 w-4" strokeWidth={1.65} aria-hidden="true" />
                  </a>
                  <a
                    href="#/login"
                    onClick={() => setOpen(false)}
                    className="inline-flex h-11 items-center rounded-full border border-[var(--rule-strong)] bg-[var(--paper-raised)] px-5 text-sm font-semibold text-[var(--ink)]"
                  >
                    Sign in
                  </a>
                </>
              )}
            </div>
          </nav>
        </div>
      )}

      <style>{`
        @keyframes navPopoverIn {
          from { opacity: 0; transform: translateY(-6px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes navDrawerFade {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes navStaggerUp {
          from { opacity: 0; transform: translateY(14px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .nav-popover-enter {
          animation: navPopoverIn 0.24s var(--ease-fluid) both;
        }
        .nav-drawer-backdrop {
          animation: navDrawerFade 0.28s var(--ease-fluid) both;
        }
        .nav-stagger-item {
          opacity: 0;
          animation: navStaggerUp 0.44s var(--ease-fluid) calc(var(--stagger-i, 0) * 32ms) forwards;
        }
        @media (prefers-reduced-motion: reduce) {
          .nav-popover-enter,
          .nav-drawer-backdrop,
          .nav-stagger-item {
            animation: none !important;
            opacity: 1 !important;
            transform: none !important;
          }
        }
        @media (prefers-reduced-transparency: reduce) {
          .nav-glass-island,
          .nav-drawer-backdrop {
            background: var(--paper-raised) !important;
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
          }
        }
      `}</style>
    </>
  );
}
