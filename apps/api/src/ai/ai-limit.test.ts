import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException } from "@nestjs/common";
import { AiService } from "./ai.service";

function makeService(env: Record<string, string>, usedCount = 0) {
  const config = {
    get: (key: string) => env[key],
  };
  const prisma = {
    aiMessage: {
      count: async () => usedCount,
    },
  };
  return new AiService(prisma as never, config as never);
}

test("daily limit defaults to 20 prompts per day", () => {
  const svc = makeService({}) as unknown as { dailyLimit: () => number };
  assert.equal(svc.dailyLimit(), 20);
});

test("daily limit never exceeds 20 even if env asks for more", () => {
  const env = { AI_DAILY_LIMIT_PER_USER: "100" };
  const svc = makeService(env) as unknown as { dailyLimit: () => number };
  assert.equal(svc.dailyLimit(), 20);
});

test("daily limit honors lower configured values and ignores invalid input", () => {
  const lower = makeService({ AI_DAILY_LIMIT_PER_USER: "5" }) as unknown as {
    dailyLimit: () => number;
  };
  assert.equal(lower.dailyLimit(), 5);
  const bad = makeService({ AI_DAILY_LIMIT_PER_USER: "abc" }) as unknown as {
    dailyLimit: () => number;
  };
  assert.equal(bad.dailyLimit(), 20);
});

test("status reports server-authoritative remaining prompts for today", async () => {
  const svc = makeService({ AI_API_KEY: "test-key" }, 4);
  const status = await svc.status("user-1");
  assert.equal(status.dailyLimit, 20);
  assert.equal(status.usedToday, 4);
  assert.equal(status.remainingToday, 16);
});

test("chat rejects the 21st prompt of the day", async () => {
  const svc = makeService({ AI_API_KEY: "test-key" }, 20);
  await assert.rejects(
    () => svc.chat("user-1", { message: "Quiz me on my unfinished topics" }),
    (err: unknown) => {
      assert.ok(err instanceof BadRequestException);
      assert.match(err.message, /Daily AI limit reached \(20 prompts per day\)/);
      return true;
    }
  );
});
