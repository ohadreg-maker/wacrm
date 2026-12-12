import { afterEach, describe, expect, it } from "vitest";
import { authorizeCron } from "./cron-auth";

const ORIGINAL = {
  AUTOMATION_CRON_SECRET: process.env.AUTOMATION_CRON_SECRET,
  CRON_SECRET: process.env.CRON_SECRET,
};

afterEach(() => {
  if (ORIGINAL.AUTOMATION_CRON_SECRET === undefined) {
    delete process.env.AUTOMATION_CRON_SECRET;
  } else {
    process.env.AUTOMATION_CRON_SECRET = ORIGINAL.AUTOMATION_CRON_SECRET;
  }
  if (ORIGINAL.CRON_SECRET === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = ORIGINAL.CRON_SECRET;
});

function call(headers: Record<string, string>) {
  return authorizeCron(
    new Request("http://localhost/api/automations/cron", { headers }),
  );
}

describe("authorizeCron", () => {
  it("rejects when neither secret is configured", () => {
    delete process.env.AUTOMATION_CRON_SECRET;
    delete process.env.CRON_SECRET;
    expect(call({ "x-cron-secret": "anything" })).toEqual({
      ok: false,
      status: 503,
      error: "cron not configured",
    });
  });

  it("accepts the legacy x-cron-secret header", () => {
    process.env.AUTOMATION_CRON_SECRET = "cron-secret";
    delete process.env.CRON_SECRET;
    expect(call({ "x-cron-secret": "cron-secret" })).toEqual({ ok: true });
  });

  it("rejects a wrong x-cron-secret", () => {
    process.env.AUTOMATION_CRON_SECRET = "cron-secret";
    delete process.env.CRON_SECRET;
    expect(call({ "x-cron-secret": "nope" }).ok).toBe(false);
  });

  it("accepts Vercel Cron's Authorization bearer matching CRON_SECRET", () => {
    delete process.env.AUTOMATION_CRON_SECRET;
    process.env.CRON_SECRET = "vercel-secret";
    expect(call({ authorization: "Bearer vercel-secret" })).toEqual({ ok: true });
  });

  it("accepts a bearer token that matches AUTOMATION_CRON_SECRET", () => {
    process.env.AUTOMATION_CRON_SECRET = "cron-secret";
    delete process.env.CRON_SECRET;
    expect(call({ authorization: "Bearer cron-secret" })).toEqual({ ok: true });
  });

  it("does not treat x-cron-secret as CRON_SECRET", () => {
    delete process.env.AUTOMATION_CRON_SECRET;
    process.env.CRON_SECRET = "vercel-secret";
    expect(call({ "x-cron-secret": "vercel-secret" })).toMatchObject({
      ok: false,
      status: 401,
    });
  });

  it("rejects a bearer token of a different length without throwing", () => {
    process.env.AUTOMATION_CRON_SECRET = "cron-secret";
    process.env.CRON_SECRET = "vercel-secret";
    expect(call({ authorization: "Bearer short" })).toMatchObject({
      ok: false,
      status: 401,
    });
  });
});
