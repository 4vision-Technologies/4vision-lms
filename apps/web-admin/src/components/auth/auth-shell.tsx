import Link from "next/link";

/** Centered premium auth layout shared by admin sign-in and password reset. */
export function AuthShell({
  children,
  footer,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F4F7FC] px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-blue-500/10 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-40 right-[-120px] h-[380px] w-[380px] rounded-full bg-sky-400/10 blur-3xl"
      />
      <div className="relative w-full max-w-md animate-fade-up">
        <div className="mb-6 flex flex-col items-center text-center">
          <Link
            href="/login"
            className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#E4ECF7] bg-white shadow-sm shadow-blue-600/10 transition hover:border-blue-200 hover:shadow-md"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/fourvision_mark.png"
              alt="4VISION TECHNOLOGIES"
              className="h-10 w-10 object-contain"
              onError={(e) => {
                (e.target as HTMLImageElement).src = "/brand/app_icon.png";
              }}
            />
          </Link>
          <p className="mt-4 text-sm font-bold tracking-tight text-slate-900">
            4VISION TECHNOLOGIES
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.1em] text-blue-600">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-blue-600" />
            LMS Admin Panel
          </p>
        </div>

        <div className="rounded-3xl border border-[#E4ECF7] bg-white/95 p-6 shadow-card sm:p-8">
          {children}
        </div>

        {footer ? (
          <div className="mt-5 text-center text-xs text-slate-500">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
