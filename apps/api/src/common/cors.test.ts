import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  isTrustedVercelOrigin,
  parseAllowedOrigins,
} from "./cors";

const ORIGINAL_CORS_ORIGIN = process.env.CORS_ORIGIN;

afterEach(() => {
  if (ORIGINAL_CORS_ORIGIN === undefined) {
    delete process.env.CORS_ORIGIN;
  } else {
    process.env.CORS_ORIGIN = ORIGINAL_CORS_ORIGIN;
  }
});

describe("cors allowlist", () => {
  it("allows localhost by default and has no hardcoded production hosts", () => {
    delete process.env.CORS_ORIGIN;
    const allowed = parseAllowedOrigins();
    assert.notEqual(allowed, true);
    if (allowed !== true) {
      assert.ok(allowed.includes("http://localhost:3000"));
      const nonLocal = allowed.filter((o) => !o.includes("localhost") && !o.includes("127.0.0.1"));
      assert.deepEqual(nonLocal, []);
    }
  });

  it("reads extra admin origins from CORS_ORIGIN (comma separated)", () => {
    process.env.CORS_ORIGIN = "https://admin.example.com, https://lms.example.com/";
    const allowed = parseAllowedOrigins();
    assert.notEqual(allowed, true);
    if (allowed !== true) {
      assert.ok(allowed.includes("https://admin.example.com"));
      assert.ok(allowed.includes("https://lms.example.com"));
    }
  });

  it("supports CORS_ORIGIN=* escape hatch", () => {
    process.env.CORS_ORIGIN = "*";
    assert.equal(parseAllowedOrigins(), true);
  });

  it("trusts https *.vercel.app preview hosts", () => {
    assert.equal(
      isTrustedVercelOrigin("https://lms-git-main-team.vercel.app"),
      true,
    );
    assert.equal(isTrustedVercelOrigin("http://evil.vercel.app"), false);
    assert.equal(isTrustedVercelOrigin("https://evil.com"), false);
  });
});
