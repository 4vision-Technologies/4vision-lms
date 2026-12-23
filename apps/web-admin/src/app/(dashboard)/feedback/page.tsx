"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Flag,
  MessageCircleWarning,
  Radio,
  Search,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, PageMetaPill } from "@/components/ui/page-header";
import {
  FilterPills,
  PaginationBar,
} from "@/components/ui/data-table";
import { useSnackbar } from "@/components/ui/snackbar";
import { useAdminActivity } from "@/components/ui/admin-activity-provider";

type Ticket = {
  id: string;
  kind: string;
  userId: string;
  userName: string;
  title: string;
  body: string;
  status: string;
  createdAt: string;
};

type SurveyResponse = {
  id: string;
  userId?: string;
  userName: string;
  surveyTitle: string;
  answers?: Record<string, string>;
  submittedAt: string;
};

const TICKET_PAGE_SIZE = 6;
const SURVEY_PAGE_SIZE = 5;

function ticketStatusVariant(status: string) {
  const s = (status || "").toUpperCase();
  if (s === "RESOLVED" || s === "CLOSED") return "success" as const;
  if (s === "IN_PROGRESS") return "info" as const;
  return "warning" as const;
}

function ticketStatusLabel(status: string) {
  const s = (status || "").toUpperCase();
  if (s === "IN_PROGRESS") return "In progress";
  if (s === "RESOLVED") return "Resolved";
  if (s === "CLOSED") return "Closed";
  if (s === "OPEN") return "Open";
  return status;
}

function isResolved(status: string) {
  const s = (status || "").toUpperCase();
  return s === "RESOLVED" || s === "CLOSED";
}

export default function FeedbackPage() {
  const { show } = useSnackbar();
  const { refresh: refreshBadges } = useAdminActivity();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [surveys, setSurveys] = useState<SurveyResponse[]>([]);
  const [live, setLive] = useState(false);

  const [ticketQuery, setTicketQuery] = useState("");
  const [ticketFilter, setTicketFilter] = useState<"all" | "open" | "resolved">(
    "all"
  );
  const [ticketPage, setTicketPage] = useState(1);
  const [surveyQuery, setSurveyQuery] = useState("");
  const [surveyPage, setSurveyPage] = useState(1);

  const load = useCallback(async () => {
    const [t, s] = await Promise.all([
      api<Ticket[]>("/support/tickets"),
      api<SurveyResponse[]>("/support/survey/responses"),
    ]);
    setTickets(t);
    setSurveys(s);
    setLive(true);
  }, []);

  useEffect(() => {
    load().catch((e) => show(e instanceof Error ? e.message : "Failed"));
    const id = window.setInterval(() => {
      load().catch(() => {});
    }, 15000);
    return () => window.clearInterval(id);
  }, [load, show]);

  async function setStatus(id: string, status: string) {
    try {
      await api(`/support/tickets/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      show(`Ticket marked ${status.toLowerCase().replace("_", " ")}`);
      await load();
      await refreshBadges();
    } catch (e) {
      show(e instanceof Error ? e.message : "Update failed", "error");
    }
  }

  const openCount = tickets.filter((t) => !isResolved(t.status)).length;
  const resolvedCount = tickets.length - openCount;
  const reportCount = tickets.filter((t) =>
    (t.kind || "").toLowerCase().includes("report")
  ).length;
  const complainCount = tickets.length - reportCount;

  const filteredTickets = useMemo(() => {
    const q = ticketQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (ticketFilter === "open" && isResolved(t.status)) return false;
      if (ticketFilter === "resolved" && !isResolved(t.status)) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q) ||
        t.userName.toLowerCase().includes(q) ||
        t.kind.toLowerCase().includes(q)
      );
    });
  }, [tickets, ticketQuery, ticketFilter]);

  useEffect(() => {
    setTicketPage(1);
  }, [ticketQuery, ticketFilter]);

  const ticketPageCount = Math.max(
    1,
    Math.ceil(filteredTickets.length / TICKET_PAGE_SIZE)
  );
  const safeTicketPage = Math.min(ticketPage, ticketPageCount);
  const visibleTickets = filteredTickets.slice(
    (safeTicketPage - 1) * TICKET_PAGE_SIZE,
    safeTicketPage * TICKET_PAGE_SIZE
  );

  const filteredSurveys = useMemo(() => {
    const q = surveyQuery.trim().toLowerCase();
    if (!q) return surveys;
    return surveys.filter(
      (s) =>
        s.userName.toLowerCase().includes(q) ||
        s.surveyTitle.toLowerCase().includes(q)
    );
  }, [surveys, surveyQuery]);

  useEffect(() => {
    setSurveyPage(1);
  }, [surveyQuery]);

  const surveyPageCount = Math.max(
    1,
    Math.ceil(filteredSurveys.length / SURVEY_PAGE_SIZE)
  );
  const safeSurveyPage = Math.min(surveyPage, surveyPageCount);
  const visibleSurveys = filteredSurveys.slice(
    (safeSurveyPage - 1) * SURVEY_PAGE_SIZE,
    safeSurveyPage * SURVEY_PAGE_SIZE
  );

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        title="Feedback & Support"
        description="Reports, complaints and survey answers submitted from the student and staff apps."
        icon={MessageCircleWarning}
        meta={
          <>
            <PageMetaPill label="Open" value={openCount} />
            <PageMetaPill label="Reports" value={reportCount} />
            <PageMetaPill label="Complaints" value={complainCount} />
            <PageMetaPill label="Surveys" value={surveys.length} />
          </>
        }
        actions={
          <Badge variant={live ? "success" : "secondary"} className="gap-1 px-2.5 py-1">
            <Radio className="h-3 w-3" />
            {live ? "Live" : "Connecting"}
          </Badge>
        }
      />

      {/* Tickets */}
      <section className="glass-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[#EEF3FA] p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={ticketQuery}
              onChange={(e) => setTicketQuery(e.target.value)}
              placeholder="Search tickets, users, messages…"
              className="pl-9 pr-9"
            />
            {ticketQuery ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setTicketQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          <FilterPills
            options={[
              { id: "all", label: "All", count: tickets.length },
              { id: "open", label: "Open", count: openCount },
              { id: "resolved", label: "Resolved", count: resolvedCount },
            ]}
            value={ticketFilter}
            onChange={(v) =>
              setTicketFilter(v as "all" | "open" | "resolved")
            }
          />
        </div>

        <div className="space-y-3 p-4 sm:p-5">
          {visibleTickets.map((t, i) => {
            const kindLower = (t.kind || "").toLowerCase();
            const isComplain = kindLower.includes("complain");
            const Icon = isComplain ? AlertCircle : Flag;
            return (
              <article
                key={t.id}
                className={cn(
                  "rounded-2xl border border-[#E4ECF7] bg-white p-4 transition-all duration-200 hover:border-blue-200 hover:shadow-soft animate-fade-up",
                  i < 6 ? `stagger-${i + 1}` : undefined
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={cn(
                        "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset",
                        isComplain
                          ? "bg-rose-50 text-rose-600 ring-rose-100"
                          : "bg-amber-50 text-amber-600 ring-amber-100"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-slate-900">
                        {t.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        <Badge
                          variant={isComplain ? "danger" : "warning"}
                          className="mr-1.5"
                        >
                          {t.kind}
                        </Badge>
                        <Link
                          href={`/users/${t.userId}`}
                          className="font-semibold text-blue-700 hover:underline"
                        >
                          {t.userName}
                        </Link>
                        {" · "}
                        {new Date(t.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <Badge variant={ticketStatusVariant(t.status)}>
                    {ticketStatusLabel(t.status)}
                  </Badge>
                </div>
                <p className="mt-3 whitespace-pre-wrap rounded-xl bg-[#F8FBFF] px-3.5 py-2.5 text-[13px] leading-relaxed text-slate-700">
                  {t.body}
                </p>
                {!isResolved(t.status) ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setStatus(t.id, "IN_PROGRESS")}
                    >
                      In progress
                    </Button>
                    <Button size="sm" onClick={() => setStatus(t.id, "RESOLVED")}>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Resolve
                    </Button>
                  </div>
                ) : null}
              </article>
            );
          })}
          {visibleTickets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#DCE6F5] px-4 py-10 text-center">
              <p className="text-sm font-semibold text-slate-700">
                {tickets.length === 0
                  ? "No reports or complaints yet"
                  : "No tickets match this filter"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {tickets.length === 0
                  ? "New reports from the app will appear here automatically."
                  : "Try clearing the search or switching status."}
              </p>
            </div>
          ) : null}
        </div>

        <PaginationBar
          page={safeTicketPage}
          pageCount={ticketPageCount}
          total={filteredTickets.length}
          pageSize={TICKET_PAGE_SIZE}
          onPageChange={setTicketPage}
        />
      </section>

      {/* Surveys */}
      <section className="glass-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[#EEF3FA] p-4 sm:p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-100">
              <ClipboardCheck className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h3 className="text-[15px] font-bold text-slate-900">
                Survey responses
              </h3>
              <p className="text-xs text-slate-500">
                {surveys.length} response{surveys.length === 1 ? "" : "s"}
                {surveyQuery ? ` matching “${surveyQuery}”` : ""}
              </p>
            </div>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={surveyQuery}
              onChange={(e) => setSurveyQuery(e.target.value)}
              placeholder="Search by student or survey…"
              className="pl-9 pr-9"
            />
            {surveyQuery ? (
              <button
                type="button"
                aria-label="Clear survey search"
                onClick={() => setSurveyQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>

        <div className="divide-y divide-[#EEF3FA]">
          {visibleSurveys.map((s) => (
            <div key={s.id} className="px-4 py-4 sm:px-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-slate-900">
                    {s.userId ? (
                      <Link
                        href={`/users/${s.userId}`}
                        className="text-blue-700 hover:underline"
                      >
                        {s.userName}
                      </Link>
                    ) : (
                      s.userName
                    )}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-500">
                    {s.surveyTitle}
                  </p>
                </div>
                <span className="text-[11px] font-medium text-slate-400">
                  {new Date(s.submittedAt).toLocaleString()}
                </span>
              </div>
              {s.answers && Object.keys(s.answers).length > 0 ? (
                <dl className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  {Object.entries(s.answers).map(([q, a]) => (
                    <div
                      key={q}
                      className="rounded-xl border border-[#EEF3FA] bg-[#F8FBFF] px-3 py-2"
                    >
                      <dt className="text-[11px] font-semibold text-slate-400">
                        {q}
                      </dt>
                      <dd className="mt-0.5 text-[13px] font-medium text-slate-700">
                        {a}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>
          ))}
          {visibleSurveys.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-semibold text-slate-700">
                {surveys.length === 0
                  ? "No survey answers yet"
                  : "No survey responses match your search"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {surveys.length === 0
                  ? "Responses submitted from the app will be listed here."
                  : "Try a different name or survey title."}
              </p>
            </div>
          ) : null}
        </div>

        <PaginationBar
          page={safeSurveyPage}
          pageCount={surveyPageCount}
          total={filteredSurveys.length}
          pageSize={SURVEY_PAGE_SIZE}
          onPageChange={setSurveyPage}
        />
      </section>
    </div>
  );
}
