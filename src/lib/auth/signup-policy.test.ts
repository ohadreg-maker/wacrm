import { describe, expect, it } from "vitest";
import { decideSignup } from "./signup-policy";

describe("decideSignup", () => {
  it("lets the first user create an account with no invite", () => {
    expect(
      decideSignup({ accountCount: 0, inviteProvided: false, inviteValid: false }),
    ).toEqual({ allowed: true, mode: "bootstrap" });
  });

  it("still bootstraps when a token is present but no account exists yet", () => {
    expect(
      decideSignup({ accountCount: 0, inviteProvided: true, inviteValid: false }),
    ).toEqual({ allowed: true, mode: "bootstrap" });
  });

  it("requires a valid invite once an account exists", () => {
    expect(
      decideSignup({ accountCount: 1, inviteProvided: false, inviteValid: false }),
    ).toEqual({ allowed: false, reason: "invite_required" });
    expect(
      decideSignup({ accountCount: 2, inviteProvided: true, inviteValid: false }),
    ).toEqual({ allowed: false, reason: "invite_invalid" });
    expect(
      decideSignup({ accountCount: 1, inviteProvided: true, inviteValid: true }),
    ).toEqual({ allowed: true, mode: "invite" });
  });
});
