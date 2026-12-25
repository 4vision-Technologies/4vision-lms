"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  BookOpen,
  CalendarCheck,
  GraduationCap,
  UsersRound,
  BriefcaseBusiness,
  FolderKanban,
  MessageSquare,
  ClipboardList,
  Wallet,
  Users,
  Settings,
  Search,
  LogOut,
  Menu,
  X,
  PanelLeftClose,
  PanelLeft,
  Sparkles,
  Award,
  MessageCircleWarning,
  ChevronDown,
  ShieldCheck,
  Layers,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isNavItemActive } from "@/lib/nav-active";
import { pageTitleForPath } from "@/lib/page-titles";
import { clearSession, getAdminUser, getToken } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { PageEnter } from "@/components/ui/page-enter";
import { RealtimeBridge } from "@/components/ui/realtime-bridge";
import { SnackbarProvider } from "@/components/ui/snackbar";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";
import { NotificationsProvider } from "@/components/ui/notifications-provider";
import { NotificationsBell } from "@/components/ui/notifications-bell";
import {
  AdminActivityProvider,
  useAdminActivity,
} from "@/components/ui/admin-activity-provider";
import { useNotifications } from "@/components/ui/notifications-provider";

type NavItem = { href: string; label: string; icon: LucideIcon };
type NavGroup = { label?: string; items: NavItem[] };

/** Grouped nav — clearer hierarchy, less “long random list” vibe. */
const navGroups: NavGroup[] = [
  {
    items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    label: "People",
    items: [
      { href: "/users", label: "Users", icon: Users },
      { href: "/students", label: "Students", icon: GraduationCap },
      { href: "/interns", label: "Interns", icon: FolderKanban },
      { href: "/staff", label: "Teachers", icon: BriefcaseBusiness },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/fees", label: "Student Fees", icon: Wallet },
      { href: "/leave", label: "Leave", icon: ClipboardList },
      { href: "/attendance", label: "Attendance", icon: CalendarCheck },
      { href: "/courses", label: "Courses", icon: BookOpen },
      { href: "/batches", label: "Batches", icon: Layers },
      { href: "/courses/requests", label: "Enrollments", icon: UsersRound },
    ],
  },
  {
    label: "Learning",
    items: [
      { href: "/quizzes", label: "Quizzes", icon: ClipboardList },
      { href: "/certificates", label: "Certificates", icon: Award },
      { href: "/ai", label: "4VISION Assistant", icon: Sparkles },
    ],
  },
  {
    label: "Support",
    items: [
      { href: "/inbox", label: "Chat Inbox", icon: MessageSquare },
      { href: "/feedback", label: "Feedback", icon: MessageCircleWarning },
      { href: "/system", label: "Settings", icon: Settings },
    ],
  },
];

const SIDEBAR_COLLAPSED_KEY = "lms_sidebar_collapsed";

function NavLinks({
  pathname,
  collapsed,
  onNavigate,
}: {
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const activity = useAdminActivity();
  const { unreadForSection } = useNotifications();

  const badgeFor = (href: string): number => {
    const noteCount = unreadForSection(href);
    if (href === "/inbox") return Math.max(activity.chatUnread, noteCount);
    if (href === "/fees")
      return Math.max(activity.feesAwaitingReview, noteCount);
    if (href === "/leave")
      return Math.max(activity.leavePending, noteCount);
    if (href === "/feedback") return noteCount;
    return noteCount;
  };

  return (
    <nav className="sidebar-scroll -mr-1 flex-1 space-y-5 pr-1">
      {navGroups.map((group, gi) => (
        <div key={group.label ?? `g-${gi}`} className="space-y-1">
          {group.label && !collapsed ? (
            <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">
              {group.label}
            </p>
          ) : collapsed && group.label ? (
            <div className="mx-auto mb-2 h-px w-7 bg-slate-200/80" />
          ) : null}
          {group.items.map((item) => {
            const active = isNavItemActive(pathname, item.href);
            const Icon = item.icon;
            const count = badgeFor(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "nav-link group relative flex items-center rounded-xl py-2.5 text-[13px] font-semibold",
                  collapsed ? "justify-center px-2" : "gap-3 px-3",
                  active
                    ? "bg-[#2563EB] text-white"
                    : "bg-transparent text-slate-600 hover:bg-blue-50/80 hover:text-blue-700"
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors",
                    collapsed && "h-8 w-8",
                    active
                      ? "bg-white/15 text-white"
                      : "text-slate-400 group-hover:bg-white group-hover:text-blue-600 group-hover:shadow-sm"
                  )}
                >
                  <Icon className="h-[17px] w-[17px]" strokeWidth={2} />
                </span>
                {!collapsed ? (
                  <>
                    <span className="flex-1 truncate">{item.label}</span>
                    {count > 0 ? (
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none",
                          active
                            ? "bg-white text-blue-700"
                            : "bg-blue-600 text-white shadow-sm shadow-blue-600/30"
                        )}
                      >
                        {count > 99 ? "99+" : count}
                      </span>
                    ) : null}
                  </>
                ) : count > 0 ? (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/** When admin opens a section, mark its notifications as read. */
function SectionReadOnVisit() {
  const pathname = usePathname();
  const { markSectionRead } = useNotifications();

  useEffect(() => {
    const section =
      [
        "/feedback",
        "/fees",
        "/leave",
        "/inbox",
        "/attendance",
        "/staff",
        "/interns",
      ].find((s) => pathname === s || pathname.startsWith(`${s}/`)) ?? null;
    if (!section) return;
    const t = window.setTimeout(() => markSectionRead(section), 400);
    return () => window.clearTimeout(t);
  }, [pathname, markSectionRead]);

  return null;
}

function SidebarBody({
  pathname,
  collapsed,
  onNavigate,
  onToggleCollapse,
}: {
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
  onToggleCollapse?: () => void;
}) {
  return (
    <>
      <div
        className={cn(
          "mb-5 flex items-center",
          collapsed ? "justify-center px-0" : "gap-2.5 px-1"
        )}
      >
        <Link
          href="/"
          onClick={onNavigate}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E4ECF7] bg-white shadow-sm shadow-blue-600/10 transition hover:border-blue-200 hover:shadow-md"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/fourvision_mark.png"
            alt="4VISION TECHNOLOGIES LMS"
            className="h-7 w-7 object-contain"
            onError={(e) => {
              (e.target as HTMLImageElement).src = "/brand/app_icon.png";
            }}
          />
        </Link>
        {!collapsed ? (
          <div className="min-w-0">
            <p className="truncate text-[14px] font-bold leading-tight tracking-tight text-slate-900">
              4VISION TECHNOLOGIES
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.08em] text-blue-600">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-blue-600" />
              LMS Admin Panel
            </p>
          </div>
        ) : null}
      </div>

      <NavLinks
        pathname={pathname}
        collapsed={collapsed}
        onNavigate={onNavigate}
      />

      <div className="mt-4 border-t border-slate-100 pt-3">
        {onToggleCollapse ? (
          <button
            type="button"
            className={cn(
              "flex w-full items-center rounded-xl border border-transparent py-2 text-xs font-semibold text-slate-500 transition-colors hover:border-[#E4ECF7] hover:bg-[#F4F8FE] hover:text-slate-800",
              collapsed ? "justify-center px-2" : "gap-2 px-3"
            )}
            onClick={onToggleCollapse}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeft className="h-4 w-4" strokeWidth={2} />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4 shrink-0" strokeWidth={2} />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>
        ) : null}
      </div>
    </>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("Ayaz Aslam");
  const [email, setEmail] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      if (stored === "1") setSidebarCollapsed(true);
    } catch {
      /* private mode */
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const runHeaderSearch = useCallback(
    (raw: string) => {
      const q = raw.trim();
      if (!q) return;
      const base = pathname === "/users" || pathname.startsWith("/users/")
        ? "/users"
        : "/students";
      router.push(`${base}?q=${encodeURIComponent(q)}`);
    },
    [pathname, router]
  );

  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    const trimmed = searchQ.trim();
    if (!trimmed) return;
    searchDebounceRef.current = setTimeout(() => runHeaderSearch(trimmed), 500);
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [searchQ, runHeaderSearch]);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    const user = getAdminUser();
    setName(user?.name || user?.fullName || user?.email || "Ayaz Aslam");
    setEmail(user?.email || "");
    setReady(true);
  }, [router]);

  useEffect(() => {
    setMobileOpen(false);
    setProfileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!profileOpen) return;
    function onDoc(e: MouseEvent) {
      if (!profileRef.current?.contains(e.target as Node)) setProfileOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setProfileOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [profileOpen]);

  if (!ready) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#F4F7FC] text-sm text-slate-500">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/fourvision_mark.png"
          alt="4VISION TECHNOLOGIES LMS"
          className="h-12 w-12 animate-pulse object-contain"
        />
        <p className="font-medium text-slate-500">Loading admin workspace…</p>
      </div>
    );
  }

  const logout = () => {
    clearSession();
    router.replace("/login");
  };

  const pageMeta = pageTitleForPath(pathname);
  const initialsText = (
    name
      .split(" ")
      .map((p) => p[0])
      .join("")
      .slice(0, 2) || "AA"
  ).toUpperCase();

  return (
    <SnackbarProvider>
      <ConfirmProvider>
      <NotificationsProvider>
        <AdminActivityProvider>
          <RealtimeBridge />
          <SectionReadOnVisit />
          <div className="dashboard-shell flex min-h-screen">
            {/* Desktop sidebar */}
            <aside
              className={cn(
                "fixed inset-y-0 left-0 z-30 hidden flex-col overflow-hidden border-r border-[#E4ECF7] bg-white px-3 py-4 shadow-[4px_0_24px_-18px_rgba(15,23,42,0.25)] transition-[width] duration-300 ease-out lg:flex",
                sidebarCollapsed ? "w-[76px]" : "w-[256px]"
              )}
            >
              <SidebarBody
                pathname={pathname}
                collapsed={sidebarCollapsed}
                onToggleCollapse={toggleSidebar}
              />
            </aside>

            {/* Mobile drawer */}
            {mobileOpen ? (
              <div className="fixed inset-0 z-40 lg:hidden">
                <button
                  type="button"
                  className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px] animate-fade-in"
                  aria-label="Close menu"
                  onClick={() => setMobileOpen(false)}
                />
                <aside className="absolute inset-y-0 left-0 flex w-[min(290px,86vw)] flex-col rounded-r-2xl border-r border-[#E4ECF7] bg-white px-3 py-4 shadow-pop animate-drawer-in">
                  <div className="mb-1 flex justify-end px-1">
                    <button
                      type="button"
                      className="rounded-lg p-2 text-slate-500 transition hover:bg-blue-50 hover:text-blue-700"
                      onClick={() => setMobileOpen(false)}
                      aria-label="Close menu"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <SidebarBody
                    pathname={pathname}
                    onNavigate={() => setMobileOpen(false)}
                  />
                </aside>
              </div>
            ) : null}

            <div
              className={cn(
                "flex min-h-screen min-w-0 flex-1 flex-col transition-[margin] duration-300 ease-out",
                sidebarCollapsed ? "lg:ml-[76px]" : "lg:ml-[256px]"
              )}
            >
              <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-[#E4ECF7] bg-white/95 px-3 backdrop-blur-md animate-fade-in sm:gap-4 sm:px-5 md:px-6">
                <button
                  type="button"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E4ECF7] bg-white text-slate-700 shadow-sm shadow-slate-900/[0.03] transition hover:border-blue-200 hover:bg-blue-50/60 hover:text-blue-700 lg:hidden"
                  aria-label="Open menu"
                  onClick={() => setMobileOpen(true)}
                >
                  <Menu className="h-5 w-5" strokeWidth={2} />
                </button>

                <div className="hidden min-w-0 lg:block">
                  <p className="truncate text-[15px] font-bold leading-tight text-slate-900">
                    {pageMeta.title}
                  </p>
                  <p className="truncate text-[11px] font-medium text-slate-400">
                    {pageMeta.description ?? "Admin Overview"}
                  </p>
                </div>

                <div className="relative min-w-0 flex-1 lg:ml-auto lg:max-w-sm lg:flex-none">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-400"
                    strokeWidth={2}
                  />
                  <Input
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (searchDebounceRef.current) {
                          clearTimeout(searchDebounceRef.current);
                        }
                        runHeaderSearch(searchQ);
                      }
                    }}
                    placeholder="Search users or students…"
                    aria-label="Search users or students"
                    className="h-10 w-full rounded-xl border-transparent bg-[#F4F8FE] pl-9 pr-9 shadow-none hover:border-blue-200 focus-visible:bg-white"
                  />
                  {searchQ.trim() ? (
                    <button
                      type="button"
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:bg-white hover:text-slate-600"
                      aria-label="Clear search"
                      onClick={() => setSearchQ("")}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                  <NotificationsBell />

                  <div
                    className="hidden h-8 w-px bg-slate-200/80 sm:block"
                    aria-hidden
                  />

                  <div className="relative" ref={profileRef}>
                    <button
                      type="button"
                      onClick={() => setProfileOpen((v) => !v)}
                      aria-expanded={profileOpen}
                      aria-haspopup="menu"
                      className={cn(
                        "flex items-center gap-2 rounded-xl border border-transparent px-1.5 py-1.5 transition-all duration-200 hover:border-[#E4ECF7] hover:bg-[#F4F8FE] sm:pr-2.5",
                        profileOpen && "border-[#E4ECF7] bg-[#F4F8FE]"
                      )}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-blue-500 text-[11px] font-bold text-white shadow-sm shadow-blue-600/30 ring-2 ring-white">
                        {initialsText}
                      </span>
                      <span className="hidden min-w-0 text-left leading-tight sm:block">
                        <span className="block max-w-[130px] truncate text-[13px] font-semibold text-slate-900">
                          {name.split(" ")[0] || "Admin"}
                        </span>
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Super Admin
                        </span>
                      </span>
                      <ChevronDown
                        className={cn(
                          "hidden h-3.5 w-3.5 text-slate-400 transition-transform duration-200 sm:block",
                          profileOpen && "rotate-180"
                        )}
                      />
                    </button>

                    {profileOpen ? (
                      <div
                        role="menu"
                        className="absolute right-0 z-50 mt-2 w-64 origin-top-right overflow-hidden rounded-2xl border border-[#E4ECF7] bg-white shadow-pop animate-pop"
                      >
                        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-blue-500 text-xs font-bold text-white shadow-sm shadow-blue-600/30">
                            {initialsText}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-bold text-slate-900">
                              {name}
                            </p>
                            <p className="truncate text-xs text-slate-500">
                              {email || "Super Admin"}
                            </p>
                          </div>
                        </div>
                        <div className="p-1.5">
                          <div className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-blue-700">
                            <ShieldCheck className="h-4 w-4" />
                            Super Admin access
                          </div>
                          <Link
                            href="/system"
                            role="menuitem"
                            onClick={() => setProfileOpen(false)}
                            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
                          >
                            <Settings className="h-4 w-4 text-slate-400" />
                            Settings
                          </Link>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={logout}
                            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-rose-600 transition hover:bg-rose-50"
                          >
                            <LogOut className="h-4 w-4" />
                            Logout
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              </header>

              <main className="min-w-0 flex-1 overflow-x-hidden p-3 sm:p-5 md:p-6">
                <PageEnter key={pathname}>{children}</PageEnter>
              </main>
            </div>
          </div>
        </AdminActivityProvider>
      </NotificationsProvider>
      </ConfirmProvider>
    </SnackbarProvider>
  );
}
