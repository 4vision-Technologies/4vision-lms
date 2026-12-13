import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isTrustedVercelOrigin,
  parseAllowedOrigins,
} from "./cors";

describe("cors allowlist", () => {
  it("includes the live Vercel and fourvisionlms admin hosts by default", () => {
    const allowed = parseAllowedOrigins();
    assert.notEqual(allowed, true);
    if (allowed !== true) {
      assert.ok(allowed.includes("https://lms-nu-sepia.vercel.app"));
      assert.ok(allowed.includes("https://www.4visionlms.site"));
      assert.ok(allowed.includes("https://4visionlms.site"));
      assert.ok(allowed.includes("http://localhost:3000"));
    }
  });

  it("trusts https *.vercel.app preview hosts", () => {
    assert.equal(
      isTrustedVercelOrigin("https://lms-nu-sepia.vercel.app"),
      true,
    );
    assert.equal(
      isTrustedVercelOrigin("https://lms-git-main-team.vercel.app"),
      true,
    );
    assert.equal(isTrustedVercelOrigin("http://evil.vercel.app"), false);
    assert.equal(isTrustedVercelOrigin("https://evil.com"), false);
  });
});
