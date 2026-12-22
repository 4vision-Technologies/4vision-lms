/**
 * Single source of truth for the LMS API URL in the admin dashboard.
 *
 * Set NEXT_PUBLIC_API_URL in .env.local (dev) / Vercel project env (prod).
 * Default is the 4VISION TECHNOLOGIES API domain.
 */
export const DEFAULT_API_URL = "https://api.4visiontechnologies.com";

function normalize(raw: string | undefined): string {
  return (raw || "").trim().replace(/\/$/, "");
}

export const API_URL = normalize(process.env.NEXT_PUBLIC_API_URL) || DEFAULT_API_URL;

/** Origin only (needed for Socket.IO, which connects to the host root). */
export function apiOrigin(): string {
  try {
    return new URL(API_URL).origin;
  } catch {
    return API_URL;
  }
}
