import { createHmac, randomInt } from "crypto";

const PASSWORD_PREFIX = "F4vision_";
const PASSWORD_LENGTH = 8;
const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGITS = "0123456789";
const ALPHABET = `${LETTERS}${DIGITS}`;

/**
 * Cryptographically secure LMS password: F4vision_ + 8 mixed letters/digits.
 * Every call produces a fresh password (at least one letter and one digit).
 */
export function generateCredentialPassword(): string {
  const chars: string[] = [
    LETTERS[randomInt(0, LETTERS.length)]!,
    DIGITS[randomInt(0, DIGITS.length)]!,
  ];
  while (chars.length < PASSWORD_LENGTH) {
    chars.push(ALPHABET[randomInt(0, ALPHABET.length)]!);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }
  return `${PASSWORD_PREFIX}${chars.join("")}`;
}

/**
 * Peppered HMAC fingerprint stored alongside the Argon2 hash so we can verify
 * (without storing plaintext) that no two accounts share a password.
 */
export function passwordFingerprint(password: string, pepper: string): string {
  return createHmac("sha256", pepper).update(password).digest("hex");
}

/** Public LMS login page shown in credential emails. */
export function lmsLoginUrl(appUrl?: string, explicit?: string): string {
  const configured = explicit?.trim();
  if (configured) return configured;
  const base = (appUrl?.trim() || "https://admin.4visiontechnologies.com").replace(
    /\/+$/,
    ""
  );
  return `${base}/login`;
}
