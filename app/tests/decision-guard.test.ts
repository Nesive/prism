import { beforeEach, describe, expect, test } from "bun:test";
import {
  claimDecision,
  isDecisionRedirected,
  markDecisionRedirected,
  releaseDecision,
  resetDecisionGuardForTests,
} from "../src/web/lib/decisionGuard";

beforeEach(() => {
  resetDecisionGuardForTests();
});

describe("decisionGuard", () => {
  test("only the first claim for a request key wins", () => {
    expect(claimDecision("oauth-authorize:a")).toBe(true);
    expect(claimDecision("oauth-authorize:a")).toBe(false);
    expect(claimDecision("oauth-authorize:a")).toBe(false);
  });

  test("different request keys are independent", () => {
    expect(claimDecision("oauth-authorize:a")).toBe(true);
    expect(claimDecision("oauth-authorize:b")).toBe(true);
    expect(claimDecision("oauth-2fa:a")).toBe(true);
  });

  test("a redirected decision stays claimed and reports redirected", () => {
    expect(claimDecision("k")).toBe(true);
    markDecisionRedirected("k");
    expect(isDecisionRedirected("k")).toBe(true);
    expect(claimDecision("k")).toBe(false);
  });

  test("release frees an in-flight key for retry", () => {
    expect(claimDecision("k")).toBe(true);
    releaseDecision("k");
    expect(isDecisionRedirected("k")).toBe(false);
    expect(claimDecision("k")).toBe(true);
  });

  test("release never frees a redirected key", () => {
    expect(claimDecision("k")).toBe(true);
    markDecisionRedirected("k");
    releaseDecision("k");
    expect(isDecisionRedirected("k")).toBe(true);
    expect(claimDecision("k")).toBe(false);
  });
});
