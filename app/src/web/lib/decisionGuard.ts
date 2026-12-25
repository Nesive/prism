// Single-flight guard for OAuth decision POSTs (authorize / 2FA confirm).
//
// State lives at module level, not in a component ref: a remount (hydration
// mismatch, lazy-route remount, StrictMode double-effect) resets refs and
// used to fire a second approve for the same request. One branch succeeded
// and started navigating to the code callback, which aborted the other
// branch's fetch; the aborted branch then navigated to an
// error=server_error callback and overwrote the successful redirect.
//
// Rules:
// - claimDecision: only the first caller for a request key may POST.
// - markDecisionRedirected: once a redirect (code or error) is issued, no
//   late failure may issue another one.
// - releaseDecision: a recoverable in-page failure frees the key so the
//   user can retry; it never frees a redirected key.

type DecisionState = "inflight" | "redirected";

const decisions = new Map<string, DecisionState>();

export function claimDecision(key: string): boolean {
  if (decisions.has(key)) return false;
  decisions.set(key, "inflight");
  return true;
}

export function markDecisionRedirected(key: string): void {
  decisions.set(key, "redirected");
}

export function isDecisionRedirected(key: string): boolean {
  return decisions.get(key) === "redirected";
}

export function releaseDecision(key: string): void {
  if (decisions.get(key) === "inflight") decisions.delete(key);
}

// A BFCache restore is a fresh user intent (back button after the redirect
// completed): forget prior decisions so the page is usable again.
if (typeof window !== "undefined") {
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) decisions.clear();
  });
}

export function resetDecisionGuardForTests(): void {
  decisions.clear();
}
