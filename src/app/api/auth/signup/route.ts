import { NextResponse } from "next/server";
import { evaluateSignupAccess } from "@/lib/auth/signup-access";
import { requestOrigin } from "@/lib/http/request-origin";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  RATE_LIMITS,
} from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function inviteFrom(request: Request, body?: { invite?: unknown }): string | null {
  const fromBody = typeof body?.invite === "string" ? body.invite.trim() : "";
  if (fromBody) return fromBody;
  const fromQuery = new URL(request.url).searchParams.get("invite")?.trim() ?? "";
  return fromQuery || null;
}

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(`signup-policy:${ip}`, RATE_LIMITS.signup);
  if (!limit.success) return rateLimitResponse(limit);

  try {
    const decision = await evaluateSignupAccess(inviteFrom(request));
    if (!decision.allowed) {
      return NextResponse.json(
        { allowed: false, reason: decision.reason },
        { status: 403 },
      );
    }
    return NextResponse.json({ allowed: true, mode: decision.mode });
  } catch (err) {
    console.error("[GET /api/auth/signup] policy check failed:", err);
    return NextResponse.json({ error: "signup_unavailable" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(`signup:${ip}`, RATE_LIMITS.signup);
  if (!limit.success) return rateLimitResponse(limit);

  const body = (await request.json().catch(() => null)) as {
    fullName?: unknown;
    email?: unknown;
    password?: unknown;
    invite?: unknown;
  } | null;

  const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const invite = inviteFrom(request, body ?? undefined);

  if (!email || !email.includes("@") || password.length < 6) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  let decision;
  try {
    decision = await evaluateSignupAccess(invite);
  } catch (err) {
    console.error("[POST /api/auth/signup] policy check failed:", err);
    return NextResponse.json({ error: "signup_unavailable" }, { status: 503 });
  }

  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.reason },
      { status: 403 },
    );
  }

  const next =
    decision.mode === "invite" && invite
      ? `/join/${encodeURIComponent(invite)}`
      : "/dashboard";
  const origin = requestOrigin(request);
  const emailRedirectTo = origin
    ? `${origin}/auth/callback?next=${encodeURIComponent(next)}`
    : undefined;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        ...(invite ? { invite_token: invite } : {}),
      },
      emailRedirectTo,
    },
  });

  if (error) {
    return NextResponse.json(
      { error: "signup_failed", message: error.message },
      { status: 400 },
    );
  }

  return NextResponse.json({
    ok: true,
    needsEmailConfirmation: !data.session,
    next,
  });
}
