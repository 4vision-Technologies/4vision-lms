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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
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
  subtitle = "Login credentials are emailed to the user’s Gmail address.",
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
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={subtitle}
      icon={CheckCircle2}
      tone="blue"
      size="md"
      dismissible={!sending}
      labelledBy="credentials-modal-title"
      bodyClassName="space-y-4"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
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
      }
    >
      <dl className="overflow-hidden rounded-xl border border-[#E4ECF7]">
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
                <p className="font-semibold">Login credentials emailed</p>
                <p className="text-xs text-emerald-700">
                  Sent to {credentials.email}
                  {sentAt ? ` at ${formatSentAt(sentAt)}` : ""}. If it is not in
                  their inbox, ask them to check Spam or Promotions.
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
    </Modal>
  );
}
