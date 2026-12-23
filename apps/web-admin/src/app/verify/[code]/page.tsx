"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { API_URL } from "@/lib/api-base";

type VerifyResult =
  | {
      valid: true;
      verificationCode: string;
      title: string;
      recipientName: string;
      courseTitle?: string | null;
      issuedAt: string;
      fingerprint: string;
    }
  | { valid: false; message: string };

export default function VerifyCertificatePage() {
  const params = useParams<{ code: string }>();
  const code = decodeURIComponent(params.code || "");
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `${API_URL}/certificates/verify/${encodeURIComponent(code)}`
        );
        const data = (await res.json()) as VerifyResult;
        if (!cancelled) setResult(data);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Verification failed");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F4F7FC] px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-blue-500/10 blur-3xl"
      />
      <div className="relative w-full max-w-lg animate-fade-up rounded-3xl border border-[#E4ECF7] bg-white p-6 shadow-card sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#E4ECF7] bg-white shadow-sm shadow-blue-600/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/fourvision_mark.png"
              alt="4VISION TECHNOLOGIES"
              className="h-7 w-7 object-contain"
            />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-blue-600">
              4VISION TECHNOLOGIES LMS
            </p>
            <p className="text-xs text-slate-500">
              Code: <span className="font-mono font-medium text-slate-700">{code}</span>
            </p>
          </div>
        </div>
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">
          Certificate verification
        </h1>

        {error ? (
          <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm text-rose-700">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}
        {!result && !error ? (
          <div className="mt-6 flex items-center gap-2.5 rounded-2xl border border-[#E4ECF7] bg-[#FAFCFF] p-4 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            Checking certificate…
          </div>
        ) : null}

        {result && !result.valid ? (
          <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm text-rose-700">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{result.message || "This certificate could not be verified."}</span>
          </div>
        ) : null}

        {result && result.valid ? (
          <div className="mt-6 space-y-3 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              Valid certificate
            </p>
            <div className="space-y-1 text-sm text-slate-700">
              <p>
                <span className="text-slate-500">Recipient:</span>{" "}
                {result.recipientName}
              </p>
              <p>
                <span className="text-slate-500">Title:</span> {result.title}
              </p>
              {result.courseTitle ? (
                <p>
                  <span className="text-slate-500">Course:</span>{" "}
                  {result.courseTitle}
                </p>
              ) : null}
              <p>
                <span className="text-slate-500">Issued:</span>{" "}
                {new Date(result.issuedAt).toLocaleDateString()}
              </p>
              <p className="font-mono text-xs text-slate-500">
                Fingerprint: {result.fingerprint}
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
