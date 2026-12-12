/**
 * Where to send someone after sign-in. Only same-site relative paths are
 * allowed, so a crafted link cannot bounce users to another site.
 */
export function safeNext(value: unknown, fallback = "/trips"): string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\")
    ? value
    : fallback;
}

/** Pages anyone can open. Every other page needs a signed-in account (ADR 0010). */
export function isPublicPath(pathname: string): boolean {
  return pathname === "/" || pathname === "/sign-in" || pathname.startsWith("/auth/");
}
