"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { roleLabel } from "@/lib/roles";
import { useSnackbar } from "@/components/ui/snackbar";

export type CredentialView = {
  userId: string;
  fullName: string;
  email: string;
  password: string;
  accountType: string;
  loginUrl?: string;
};

export type CredentialsModalProps = {
  open: boolean;
  credentials: CredentialView | null;
  title?: string;
  subtitle?: string;
  sentAt?: string | null;
  sendError?: string | null;
  sending?: boolean;
  allowSend?: boolean;
  onSend?: () => void;
  onClose: () => void;
};

function formatSentAt(value?: string | null) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

export function CredentialsModal({
  open,
  credentials,
  title = "User Account Created Successfully",
  subtitle = "Review the credentials below, then send them to the user’s Gmail address.",
  sentAt,
  sendError,
  sending = false,
  allowSend = true,
  onSend,
  onClose,
}: CredentialsModalProps) {
  const { show } = useSnackbar();
  const [reveal, setReveal] = useState(true);

  useEffect(() => {
    if (open) setReveal(true);
  }, [open, credentials?.password]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !sending) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, sending, onClose]);

  if (!open || !credentials) return null;

  const sent = Boolean(sentAt);

  function copyText(text: string, message: string) {
    if (!credentials) return;
    navigator.clipboard
      .writeText(text)
      .then(() => show(message))
      .catch(() => show("Could not copy to clipboard", "error"));
  }

  function copyAll() {
    if (!credentials) return;
    const lines = [
      "LMS Login Credentials",
      `Full Name: ${credentials.fullName}`,
      `Email: ${credentials.email}`,
      `Password: ${credentials.password}`,
      `Account Type: ${roleLabel(credentials.accountType)}`,
    ];
    if (credentials.loginUrl) lines.push(`Login URL: ${credentials.loginUrl}`);
    copyText(lines.join("\n"), "Credentials copied");
  }

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="credentials-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !sending) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-5 text-white">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <div>
              <h2
                id="credentials-modal-title"
                className="text-base font-semibold leading-tight"
              >
                {title}
              </h2>
              <p className="mt-1 text-xs text-blue-100">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            className="rounded-lg p-1.5 text-blue-100 transition hover:bg-white/15 hover:text-white disabled:opacity-50"
            disabled={sending}
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[65vh] space-y-4 overflow-y-auto px-6 py-5">
          <dl className="overflow-hidden rounded-xl border border-slate-200">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Full Name
              </dt>
              <dd className="text-right text-sm font-semibold text-slate-900">
                {credentials.fullName}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Email
              </dt>
              <dd className="break-all text-right text-sm font-medium text-slate-900">
                {credentials.email}
              </dd>
            </div>
            <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-3">
              <dt className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">
                <KeyRound className="h-3.5 w-3.5" />
                Password
              </dt>
              <dd className="flex flex-wrap items-center gap-2">
                <code className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm font-semibold tracking-wide text-slate-900">
                  {reveal ? credentials.password : "•".repeat(credentials.password.length)}
                </code>
                <button
                  type="button"
                  aria-label={reveal ? "Hide password" : "Show password"}
                  title={reveal ? "Hide password" : "Show password"}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50"
                  onClick={() => setReveal((v) => !v)}
                >
                  {reveal ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Copy password"
                  title="Copy password"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50"
                  onClick={() => copyText(credentials.password, "Password copied")}
                >
                  <Copy className="h-4 w-4" />
                </button>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Account Type
              </dt>
              <dd className="text-right text-sm font-semibold text-slate-900">
                {roleLabel(credentials.accountType)}
              </dd>
            </div>
          </dl>

          {credentials.loginUrl ? (
            <p className="break-all rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
              Login URL:{" "}
              <a
                href={credentials.loginUrl}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-blue-600 hover:underline"
              >
                {credentials.loginUrl}
              </a>
            </p>
          ) : null}

          {sent ? (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Login credentials sent</p>
                <p className="text-xs text-emerald-700">
                  Delivered to {credentials.email}
                  {sentAt ? ` at ${formatSentAt(sentAt)}` : ""}.
                </p>
              </div>
            </div>
          ) : null}

          {sendError ? (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Email could not be sent</p>
                <p className="break-words text-xs text-rose-700">{sendError}</p>
                <p className="mt-1 text-xs text-rose-700">
                  You can still copy the credentials above and share them
                  securely with the user.
                </p>
              </div>
            </div>
          ) : null}

          <p className="text-xs text-slate-500">
            Keep these credentials secure. The user can change their password
            after signing in.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-4">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={copyAll}
          >
            <Copy className="mr-1.5 h-3.5 w-3.5" />
            Copy credentials
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={sending}
              onClick={onClose}
            >
              Done
            </Button>
            {allowSend && onSend ? (
              <Button
                type="button"
                size="sm"
                disabled={sending}
                onClick={onSend}
              >
                {sending ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Mail className="mr-1.5 h-3.5 w-3.5" />
                )}
                {sending
                  ? "Sending…"
                  : sent
                    ? "Send Credentials Again"
                    : "Send Login Credentials"}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
