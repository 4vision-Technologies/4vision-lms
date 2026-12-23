"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { AuthShell } from "@/components/auth/auth-shell";
import { loginAdmin } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await loginAdmin(email.trim(), password.trim());
      router.replace("/");
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Sign-in failed";
      const lower = raw.toLowerCase();
      if (
        lower.includes("invalid email or password") ||
        lower.includes("incorrect password") ||
        lower.includes("wrong password")
      ) {
        setError("Incorrect email or password. Please try again.");
      } else if (lower.includes("no account") || lower.includes("not found")) {
        setError("No account found with this email.");
      } else if (lower.includes("not active")) {
        setError("This account is not active. Please contact your admin.");
      } else if (lower.includes("must be an email") || lower.includes("valid email")) {
        setError("Please enter a valid email address.");
      } else if (lower.includes("password") && (lower.includes("8") || lower.includes("longer"))) {
        setError("Password must be at least 8 characters.");
      } else if (lower.includes("admin access")) {
        setError("This portal is for admins only.");
      } else {
        setError(raw.length < 120 ? raw : "Sign-in failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      footer={
        <>
          Access is restricted to authorized staff.{" "}
          <Link href="/privacy" className="font-medium text-blue-700 hover:underline">
            Privacy Policy
          </Link>
        </>
      }
    >
      <div className="mb-6 text-center">
        <h1 className="text-xl font-bold tracking-tight text-slate-900">
          Admin sign in
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Sign in with your 4VISION admin credentials.
        </p>
      </div>
      <form className="space-y-4" onSubmit={onSubmit}>
        <FormField label="Email" htmlFor="email">
          <Input
            id="email"
            type="email"
            placeholder="you@4visiontechnologies.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            className="h-11"
            required
          />
        </FormField>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="password">Password</Label>
            <span
              className="cursor-default text-xs font-medium text-slate-400"
              title="Self-service reset is locked. Set passwords from the Users dashboard."
            >
              Forgot password? (Coming soon)
            </span>
          </div>
          <PasswordInput
            id="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            className="h-11"
            required
          />
        </div>
        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-100 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-600"
          >
            {error}
          </p>
        ) : null}
        <Button className="h-11 w-full text-sm" type="submit" disabled={loading}>
          {loading ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </AuthShell>
  );
}
