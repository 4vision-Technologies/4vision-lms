import assert from "node:assert/strict";
import test from "node:test";
import {
  generateCredentialPassword,
  lmsLoginUrl,
  passwordFingerprint,
} from "./credentials";

test("credential password matches F4vision_ format", () => {
  for (let i = 0; i < 50; i++) {
    const pwd = generateCredentialPassword();
    assert.match(pwd, /^F4vision_[A-Za-z0-9]{8}$/);
    assert.ok(/[A-Za-z]/.test(pwd.slice(9)));
    assert.ok(/[0-9]/.test(pwd.slice(9)));
  }
});

test("credential passwords are unique across a large batch", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const pwd = generateCredentialPassword();
    assert.ok(!seen.has(pwd), `duplicate password generated: ${pwd}`);
    seen.add(pwd);
  }
});

test("password fingerprint is deterministic and peppered", () => {
  const a = passwordFingerprint("F4vision_abcd1234", "pepper-1");
  const b = passwordFingerprint("F4vision_abcd1234", "pepper-1");
  const c = passwordFingerprint("F4vision_abcd1234", "pepper-2");
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(a.length, 64);
});

test("login url prefers explicit configuration", () => {
  assert.equal(
    lmsLoginUrl("https://admin.example.com", "https://lms.example.com/login"),
    "https://lms.example.com/login"
  );
  assert.equal(
    lmsLoginUrl("https://admin.example.com/", ""),
    "https://admin.example.com/login"
  );
});
