import { beforeEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import {
  consumePasswordResetToken,
  issuePasswordResetToken,
  peekPasswordResetToken,
} from "../src/worker/lib/passwordReset";
import { verifyPassword } from "../src/worker/lib/crypto";
import { d1, executionCtx, migratedDatabase } from "./setup/d1";

let sqlite: Database;
let env: Env;

beforeEach(() => {
  sqlite = migratedDatabase();
  env = { DB: d1(sqlite), APP_URL: "https://id.example.com" } as unknown as Env;
  sqlite.exec(`
    INSERT INTO users (id, username, email, password_hash, created_at, updated_at)
    VALUES ('alice', 'alice', 'alice@example.com', 'pbkdf2:00:00', 0, 0);
    INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
    VALUES ('s1', 'alice', 'h1', 9999999999, 0);
    INSERT INTO oauth_tokens (id, access_token, refresh_token, client_id, user_id, expires_at, created_at)
    VALUES ('t1', 'a1', 'r1', 'client', 'alice', 9999999999, 0);
  `);
});

describe("admin-issued password reset links", () => {
  test("only the token hash is stored", async () => {
    const { token, expires_at } = await issuePasswordResetToken(
      env.DB,
      "alice",
      "admin-1",
    );
    expect(expires_at).toBeGreaterThan(Math.floor(Date.now() / 1000));
    const row = sqlite
      .query("SELECT token_hash, created_by FROM password_reset_tokens")
      .get() as { token_hash: string; created_by: string };
    expect(row.token_hash).not.toContain(token);
    expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.created_by).toBe("admin-1");
  });

  test("peek does not consume; consume sets password and revokes everything", async () => {
    const { token } = await issuePasswordResetToken(env.DB, "alice", "admin-1");
    expect((await peekPasswordResetToken(env.DB, token))?.username).toBe(
      "alice",
    );
    expect((await peekPasswordResetToken(env.DB, token))?.username).toBe(
      "alice",
    );

    const userId = await consumePasswordResetToken(
      env,
      executionCtx,
      token,
      "a-brand-new-password",
    );
    expect(userId).toBe("alice");
    const user = sqlite
      .query("SELECT password_hash FROM users WHERE id = 'alice'")
      .get() as { password_hash: string };
    expect(
      await verifyPassword("a-brand-new-password", user.password_hash),
    ).toBe(true);
    expect(sqlite.query("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({
      n: 0,
    });
    expect(
      sqlite.query("SELECT COUNT(*) AS n FROM oauth_tokens").get(),
    ).toEqual({ n: 0 });
  });

  test("a token can be consumed only once", async () => {
    const { token } = await issuePasswordResetToken(env.DB, "alice", null);
    expect(
      await consumePasswordResetToken(
        env,
        executionCtx,
        token,
        "first-password-1",
      ),
    ).toBe("alice");
    expect(
      await consumePasswordResetToken(
        env,
        executionCtx,
        token,
        "second-password-2",
      ),
    ).toBeNull();
    expect(await peekPasswordResetToken(env.DB, token)).toBeNull();
  });

  test("issuing a new link invalidates the previous one", async () => {
    const first = await issuePasswordResetToken(env.DB, "alice", null);
    const second = await issuePasswordResetToken(env.DB, "alice", null);
    expect(await peekPasswordResetToken(env.DB, first.token)).toBeNull();
    expect((await peekPasswordResetToken(env.DB, second.token))?.user_id).toBe(
      "alice",
    );
  });

  test("expired and unknown tokens are refused", async () => {
    const { token } = await issuePasswordResetToken(env.DB, "alice", null, -1);
    expect(await peekPasswordResetToken(env.DB, token)).toBeNull();
    expect(
      await consumePasswordResetToken(
        env,
        executionCtx,
        token,
        "some-password-123",
      ),
    ).toBeNull();
    expect(await peekPasswordResetToken(env.DB, "not-a-real-token")).toBeNull();
  });
});
