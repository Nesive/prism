import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { secureHeadersOptions } from "../src/worker/lib/securityHeaders";

describe("security headers", () => {
  test("COOP allows popups so relying-party SSO popups keep window.opener", async () => {
    const app = new Hono();
    app.use("*", secureHeaders(secureHeadersOptions));
    app.get("/", (c) => c.text("ok"));
    const res = await app.request("/");
    expect(res.headers.get("Cross-Origin-Opener-Policy")).toBe(
      "same-origin-allow-popups",
    );
    // Framing and cross-origin resource embedding stay locked down.
    expect(res.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(res.headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});
