/**
 * Public origin to bake into links we hand back to the operator
 * (invite URLs, auth email redirects).
 *
 * Resolution order, first match wins:
 *   1. `NEXT_PUBLIC_SITE_URL` — explicit config.
 *   2. `X-Forwarded-Host` (+ `X-Forwarded-Proto`) — set by Vercel,
 *      Cloudflare, nginx, and other reverse proxies.
 *   3. `Host` plus the protocol on the request URL.
 *
 * When `ALLOWED_INVITE_HOSTS` is set, forwarded and Host candidates
 * must be on that list. There is no marketing-site fallback: a fork
 * that cannot derive its own origin fails the request instead of
 * pointing the user at someone else's domain.
 */
function parseAllowedHosts(): readonly string[] | null {
  const raw = process.env.ALLOWED_INVITE_HOSTS?.trim();
  if (!raw) return null;
  const list = raw
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  return list.length > 0 ? list : null;
}

function isHostAllowed(hostname: string, allowList: readonly string[] | null): boolean {
  if (!allowList) return true;
  return allowList.includes(hostname.toLowerCase());
}

export function requestOrigin(request: Request): string | null {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  const allowList = parseAllowedHosts();
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwardedHost && isHostAllowed(forwardedHost, allowList)) {
    return `${forwardedProto || "https"}://${forwardedHost}`;
  }

  const host = request.headers.get("host")?.trim();
  if (host && isHostAllowed(host, allowList)) {
    const reqProto = new URL(request.url).protocol.replace(":", "");
    return `${reqProto}://${host}`;
  }

  if (allowList && (forwardedHost || host)) {
    console.warn("[requestOrigin] rejected non-allow-listed host:", {
      forwardedHost,
      host,
      allowList,
    });
  }
  return null;
}
