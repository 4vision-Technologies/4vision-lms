/* Live E2E verification for admin-created credentials flow. Temporary — not committed. */
require("dotenv").config({ path: ".env" });
const { PrismaClient } = require("@prisma/client");
const jwt = require("jsonwebtoken");
const argon2 = require("argon2");

const prisma = new PrismaClient();
const API = "https://api.4visiontechnologies.com";
const results = [];

function ok(name, cond, extra = "") {
  results.push({ name, pass: !!cond });
  console.log(
    `${cond ? "PASS" : "FAIL"} - ${name}${extra ? " :: " + extra : ""}`
  );
}

async function call(method, path, { token, body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

(async () => {
  const admin = await prisma.user.findFirst({
    where: { accountType: "SUPER_ADMIN" },
    include: { roles: { include: { role: true } } },
  });
  if (!admin) throw new Error("no SUPER_ADMIN found");
  const adminToken = jwt.sign(
    {
      sub: admin.id,
      email: admin.email,
      accountType: admin.accountType,
      roles: admin.roles.map((r) => r.role.code),
    },
    process.env.JWT_SECRET,
    { expiresIn: "15m" }
  );

  const stamp = Date.now();
  const email1 = `e2e.student.${stamp}@gmail.com`;
  const email2 = `e2e.teacher.${stamp}@gmail.com`;
  let u1 = null;
  let u2 = null;

  try {
    // 1) Create student with auto-generated credentials
    const c1 = await call("POST", "/users", {
      token: adminToken,
      body: {
        fullName: "E2E Student",
        email: email1,
        phone: "03001234567",
        accountType: "STUDENT",
        track: "QA",
      },
    });
    u1 = c1.data?.user;
    const pwd1 = c1.data?.credentials?.password;
    ok("create student returns 201", c1.status === 201, `status=${c1.status}`);
    ok(
      "created account status is INVITED (Created – Email Pending)",
      u1?.status === "INVITED",
      `status=${u1?.status}`
    );
    ok(
      "generated password matches F4vision_ format",
      /^F4vision_[A-Za-z0-9]{8}$/.test(pwd1 || ""),
      pwd1 ? "format ok" : "missing"
    );
    ok(
      "creation response never exposes passwordHash",
      Boolean(c1.data?.user) && !("passwordHash" in c1.data.user)
    );
    const db1 = await prisma.user.findUnique({ where: { id: u1.id } });
    ok(
      "DB stores argon2id hash",
      !!db1?.passwordHash && db1.passwordHash.startsWith("$argon2id$")
    );
    ok("DB stores unique password fingerprint", !!db1?.passwordFingerprint);
    ok(
      "DB hash matches generated password",
      await argon2.verify(db1.passwordHash, pwd1)
    );

    // 2) Duplicate email is blocked (case-insensitive)
    const dup = await call("POST", "/users", {
      token: adminToken,
      body: {
        fullName: "Dup User",
        email: email1.toUpperCase(),
        phone: "03001234567",
        accountType: "STUDENT",
      },
    });
    ok("duplicate email blocked with 409", dup.status === 409, `${dup.status}`);

    // 3) Create teacher with a different password
    const c2 = await call("POST", "/users", {
      token: adminToken,
      body: {
        fullName: "E2E Teacher",
        email: email2,
        phone: "03007654321",
        accountType: "STAFF",
      },
    });
    u2 = c2.data?.user;
    const pwd2 = c2.data?.credentials?.password;
    ok("create teacher returns 201", c2.status === 201, `status=${c2.status}`);
    ok(
      "every user gets a different password",
      Boolean(pwd2) && pwd2 !== pwd1
    );

    // 4) Send credentials with email provider unconfigured -> clean 502, no state change
    const send = await call("POST", `/users/${u1.id}/send-credentials`, {
      token: adminToken,
      body: { password: pwd1 },
    });
    ok(
      "send-credentials reports clear email error while provider unconfigured",
      send.status === 502 &&
        /Email delivery failed/.test(JSON.stringify(send.data)),
      `${send.status} ${JSON.stringify(send.data).slice(0, 140)}`
    );
    const afterSend = await call("GET", `/users/${u1.id}`, {
      token: adminToken,
    });
    ok(
      "status stays INVITED after failed email",
      afterSend.data?.status === "INVITED",
      `status=${afterSend.data?.status}`
    );
    ok(
      "credentialsSentAt stays empty after failed email",
      afterSend.data?.credentialsSentAt == null
    );

    // 5) Send with wrong password is rejected
    const badSend = await call("POST", `/users/${u1.id}/send-credentials`, {
      token: adminToken,
      body: { password: "F4vision_wrong123" },
    });
    ok(
      "send-credentials rejects mismatched password (409)",
      badSend.status === 409,
      `${badSend.status}`
    );

    // 6) Login with generated credentials activates account
    const login1 = await call("POST", "/auth/login", {
      body: { email: email1, password: pwd1 },
    });
    ok("login with generated credentials succeeds", login1.status === 201, `status=${login1.status}`);
    ok(
      "login response shows ACTIVE",
      login1.data?.user?.status === "ACTIVE",
      `status=${login1.data?.user?.status}`
    );
    const tok1 = login1.data?.accessToken;
    const ref1 = login1.data?.refreshToken;
    const me1 = await call("GET", "/auth/me", { token: tok1 });
    ok(
      "authenticated /auth/me works and is ACTIVE",
      me1.status === 200 && me1.data?.status === "ACTIVE",
      `${me1.status}:${me1.data?.status}`
    );
    const db1b = await prisma.user.findUnique({ where: { id: u1.id } });
    ok(
      "DB status ACTIVE + activatedAt set",
      db1b.status === "ACTIVE" && !!db1b.activatedAt
    );

    // 7) Suspend -> immediate lockout
    const susp = await call("PATCH", `/users/${u1.id}`, {
      token: adminToken,
      body: { status: "INACTIVE" },
    });
    ok("suspend PATCH succeeds", susp.status === 200, `status=${susp.status}`);
    const loginBlocked = await call("POST", "/auth/login", {
      body: { email: email1, password: pwd1 },
    });
    ok(
      "suspended user cannot log in (401)",
      loginBlocked.status === 401,
      `${loginBlocked.status}`
    );
    const meBlocked = await call("GET", "/auth/me", { token: tok1 });
    ok(
      "suspended user's existing access token is rejected",
      meBlocked.status === 401,
      `${meBlocked.status} ${JSON.stringify(meBlocked.data)}`
    );
    const refBlocked = await call("POST", "/auth/refresh", {
      body: { refreshToken: ref1 },
    });
    ok(
      "suspended user's refresh token is rejected",
      refBlocked.status === 401,
      `${refBlocked.status}`
    );
    const resendSusp = await call(
      "POST",
      `/users/${u1.id}/resend-credentials`,
      { token: adminToken }
    );
    ok(
      "resend credentials blocked for suspended account (400)",
      resendSusp.status === 400,
      `${resendSusp.status}`
    );

    // 8) Reactivate
    const act = await call("PATCH", `/users/${u1.id}`, {
      token: adminToken,
      body: { status: "ACTIVE" },
    });
    ok(
      "activate PATCH succeeds",
      act.status === 200 && act.data?.status === "ACTIVE",
      `${act.status}/${act.data?.status}`
    );

    // 9) Reset password (provider unconfigured -> new password committed + returned)
    const reset = await call("POST", `/users/${u1.id}/reset-password`, {
      token: adminToken,
    });
    const pwd3 = reset.data?.credentials?.password;
    ok("reset-password returns 201", reset.status === 201, `status=${reset.status}`);
    ok(
      "reset returns new unique F4vision_ password",
      /^F4vision_[A-Za-z0-9]{8}$/.test(pwd3 || "") &&
        pwd3 !== pwd1 &&
        pwd3 !== pwd2
    );
    ok(
      "reset reports email failure gracefully",
      reset.data?.emailed === false &&
        /not configured|Email delivery/i.test(String(reset.data?.emailError)),
      String(reset.data?.emailError).slice(0, 90)
    );
    const oldLogin = await call("POST", "/auth/login", {
      body: { email: email1, password: pwd1 },
    });
    ok(
      "old password invalid after reset (401)",
      oldLogin.status === 401,
      `${oldLogin.status}`
    );
    const newLogin = await call("POST", "/auth/login", {
      body: { email: email1, password: pwd3 },
    });
    ok(
      "new password logs in successfully",
      newLogin.status === 201,
      `${newLogin.status}`
    );

    // 10) Resend credentials fails cleanly and keeps stored password
    const resend = await call("POST", `/users/${u1.id}/resend-credentials`, {
      token: adminToken,
    });
    ok(
      "resend-credentials returns clear 502 when provider unconfigured",
      resend.status === 502 &&
        /Email delivery failed/.test(JSON.stringify(resend.data)),
      `${resend.status}`
    );
    const stillNew = await call("POST", "/auth/login", {
      body: { email: email1, password: pwd3 },
    });
    ok(
      "password unchanged after failed resend",
      stillNew.status === 201,
      `${stillNew.status}`
    );

    // 11) Non-admin access control
    const teacherLogin = await call("POST", "/auth/login", {
      body: { email: email2, password: pwd2 },
    });
    ok(
      "teacher can log in and is activated",
      teacherLogin.status === 201 &&
        teacherLogin.data?.user?.status === "ACTIVE",
      `${teacherLogin.status}:${teacherLogin.data?.user?.status}`
    );
    const tTok = teacherLogin.data?.accessToken;
    const forbiddenReset = await call("POST", `/users/${u1.id}/reset-password`, {
      token: tTok,
    });
    ok(
      "STAFF cannot reset another user's password (403)",
      forbiddenReset.status === 403,
      `${forbiddenReset.status}`
    );
    const forbiddenCreate = await call("POST", "/users", {
      token: tTok,
      body: {
        fullName: "X",
        email: `x${stamp}@gmail.com`,
        phone: "03000000000",
        accountType: "STUDENT",
      },
    });
    ok(
      "STAFF cannot create users (403)",
      forbiddenCreate.status === 403,
      `${forbiddenCreate.status}`
    );
    const forbiddenSend = await call(
      "POST",
      `/users/${u1.id}/send-credentials`,
      { token: tTok, body: { password: pwd3 } }
    );
    ok(
      "STAFF cannot send credentials (403)",
      forbiddenSend.status === 403,
      `${forbiddenSend.status}`
    );
    const unauth = await call("POST", `/users/${u1.id}/reset-password`);
    ok(
      "unauthenticated reset-password rejected (401)",
      unauth.status === 401,
      `${unauth.status}`
    );
  } finally {
    for (const u of [u1, u2]) {
      if (u?.id) {
        try {
          const del = await call("DELETE", `/users/${u.id}`, {
            token: adminToken,
          });
          console.log(`cleanup ${u.email}: ${del.status}`);
        } catch (e) {
          console.log(`cleanup failed for ${u.email}: ${e}`);
        }
      }
    }
    await prisma.$disconnect();
  }

  const failed = results.filter((r) => !r.pass);
  console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
