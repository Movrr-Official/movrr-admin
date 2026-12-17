/**
 * True when `pathname` is exactly `prefix` or a nested path under it.
 * Avoids false positives like `/authorization` matching `/auth`.
 */
export function matchesPathPrefix(pathname: string, prefix: string): boolean {
  if (!pathname || !prefix) return false;
  if (pathname === prefix) return true;
  const normalized = prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
  return pathname.startsWith(`${normalized}/`);
}

export function matchesAnyPathPrefix(
  pathname: string,
  prefixes: readonly string[],
): boolean {
  return prefixes.some((prefix) => matchesPathPrefix(pathname, prefix));
}

/**
 * Rider-owned Platform paths: these handlers act on the caller's own active Rider
 * profile, so it is selected before any Staff or organisation relationship.
 * Without an active Rider profile resolution is unchanged and remains denied.
 */
export function isRiderOwnedApiPath(pathname: string): boolean {
  return /^\/api\/v1\/(?:rewards|riders\/me|community-rides)(?:\/|$)/.test(pathname);
}

export function isPlatformBearerApiPath(pathname: string): boolean {
  // These exact Platform paths enforce bearer identity and capabilities in their
  // handlers. Partner commands additionally authorize the actual target in SQL.
  return (
    pathname === "/api/v1/riders/me/challenges" ||
    pathname === "/api/v1/riders/me/feedback" ||
    pathname === "/api/v1/wallet/statement" ||
    pathname === "/api/v1/government/me" ||
    pathname === "/api/v1/government/programmes" ||
    pathname === "/api/v1/me/memberships" ||
    /^\/api\/v1\/organisations(?:\/[^/]+(?:\/(?:staff|invitations|locations))?)?$/.test(pathname) ||
    /^\/api\/v1\/campaigns(?:\/[^/]+(?:\/status)?)?$/.test(pathname) ||
    pathname === "/api/v1/partners/analytics" ||
    pathname === "/api/v1/fulfilment/health" ||
    pathname === "/api/v1/fulfilment/exceptions" ||
    pathname.startsWith("/api/sessions/") ||
    /^\/api\/v1\/(?:partners\/(?:locations|me|resources|validate|collections\/confirm|fulfilments\/(?:pending|history)|rewards(?:\/[^/]+)?|settings|staff)|wallet\/(?:balance|transactions)|rewards\/(?:catalog(?:\/[^/]+)?|redeem|redemptions(?:\/[^/]+(?:\/(?:cancel|reconcile-refund))?)?)|riders\/me\/(?:rides|achievements|accessories|brands|impact)|riders\/me\/campaigns(?:\/(?:opt-in|withdraw|confirm))?|community-rides(?:\/[^/]+(?:\/(?:join|leave|cancel|cover))?)?|fulfilment(?:\/tokens\/consume|\/[^/]+(?:\/(?:timeline|token|cancel|refund|confirm-collection|retry))?)?)$/.test(
      pathname,
    )
  );
}
