// Options for Hono's secureHeaders middleware.
//
// Cross-Origin-Opener-Policy is relaxed from the middleware default
// ("same-origin") to "same-origin-allow-popups": relying parties that open
// the sign-in page in a popup (e.g. OpenList's SSO flow) need window.opener
// to survive so the callback can postMessage the result back. The
// allow-popups value only preserves the opener relationship for popups the
// relying party itself opened; it does not grant cross-origin DOM access,
// and framing stays blocked by X-Frame-Options: SAMEORIGIN (unchanged
// default) while cross-origin embedding of resources stays blocked by
// Cross-Origin-Resource-Policy: same-origin (also unchanged).
export const secureHeadersOptions = {
  crossOriginOpenerPolicy: "same-origin-allow-popups",
} as const;
