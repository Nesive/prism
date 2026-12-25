import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { deliverBackChannelLogout } from "../src/worker/lib/backchannelLogout";
import { decodeBase64urlJson } from "../src/worker/lib/crypto";
import { MemoryKv, d1, migratedDatabase } from "./setup/d1";

let sqlite: Database;
let env: Env;
let pending: Promise<unknown>[];
let ctx: ExecutionContext;
const realFetch = globalThis.fetch;

beforeEach(() => {
  sqlite = migratedDatabase();
  pending = [];
  ctx = {
    waitUntil(p: Promise<unknown>) {
      pending.push(p.catch(() => undefined));
    },
    passThroughOnException() {},
  } as unknown as ExecutionContext;
  env = {
    DB: d1(sqlite),
    KV_SESSIONS: new MemoryKv(),
    APP_URL: "https://id.example.com",
  } as unknown as Env;
  sqlite.exec(`
    INSERT INTO users (id, username, email, created_at, updated_at)
    VALUES ('alice', 'alice', 'alice@example.com', 0, 0);
    INSERT INTO oauth_apps (id, client_id, client_secret, name, owner_id, redirect_uris, allowed_scopes, backchannel_logout_uri, created_at, updated_at)
    VALUES ('app1', 'client-1', 'secret', 'App One', 'alice', '[]', 'openid', 'https://rp.example.com/backchannel-logout', 0, 0);
    INSERT INTO oauth_consents (id, user_id, client_id, scopes, granted_at)
    VALUES ('c1', 'alice', 'client-1', 'openid', 0);
  `);
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    // safeFetch resolves the host over DoH first; answer with a public IP.
    if (url.includes("dns-query") || url.includes("cloudflare-dns")) {
      return Response.json({
        Status: 0,
        Answer: [{ type: 1, data: "93.184.216.34" }],
      });
    }
    return handler(url, init);
  }) as typeof fetch;
}

describe("back-channel logout delivery", () => {
  test("POSTs a signed logout_token and audits success", async () => {
    let seenBody = "";
    stubFetch((_url, init) => {
      seenBody = String(init?.body ?? "");
      return new Response(null, { status: 200 });
    });
    await deliverBackChannelLogout(env, ctx, "alice", "session-1");
    await Promise.all(pending);

    const token = new URLSearchParams(seenBody).get("logout_token");
    expect(token).toBeTruthy();
    const payload = decodeBase64urlJson<Record<string, unknown>>(
      token!.split(".")[1],
    );
    expect(payload?.iss).toBe("https://id.example.com");
    expect(payload?.sub).toBe("alice");
    expect(payload?.aud).toBe("client-1");
    expect(payload?.sid).toBe("session-1");
    expect(payload?.nonce).toBeUndefined();
    expect(payload?.events).toEqual({
      "http://schemas.openid.net/event/backchannel-logout": {},
    });

    const audit = sqlite
      .query(
        "SELECT action, metadata FROM audit_events WHERE action = 'oauth.backchannel_logout'",
      )
      .get() as { action: string; metadata: string };
    expect(JSON.parse(audit.metadata).ok).toBe(true);
    expect(JSON.parse(audit.metadata).status).toBe(200);
  });

  test("a failing RP endpoint is audited, not thrown", async () => {
    stubFetch(() => new Response("nope", { status: 500 }));
    await deliverBackChannelLogout(env, ctx, "alice", null);
    await Promise.all(pending);
    const audit = sqlite
      .query(
        "SELECT metadata FROM audit_events WHERE action = 'oauth.backchannel_logout'",
      )
      .get() as { metadata: string };
    expect(JSON.parse(audit.metadata).ok).toBe(false);
    expect(JSON.parse(audit.metadata).status).toBe(500);
  });

  test("no registered URI means no delivery and no audit noise", async () => {
    sqlite.exec(
      "UPDATE oauth_apps SET backchannel_logout_uri = NULL WHERE id = 'app1'",
    );
    let called = false;
    stubFetch(() => {
      called = true;
      return new Response(null, { status: 200 });
    });
    await deliverBackChannelLogout(env, ctx, "alice", null);
    await Promise.all(pending);
    expect(called).toBe(false);
    expect(
      sqlite.query("SELECT COUNT(*) AS n FROM audit_events").get(),
    ).toEqual({ n: 0 });
  });
});
