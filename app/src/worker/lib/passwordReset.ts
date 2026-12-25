// Admin-issued one-time password reset links.
//
// No email dependency: an admin mints a link for a locked-out account and
// hands it over out of band. Only the SHA-256 hash of the 256-bit token is
// stored (the token has enough entropy that a plain hash is safe and needs
// no key), it expires after 30 minutes, it can be consumed exactly once,
// and issuing a new link invalidates every earlier unused one for that
// user. Consuming it sets the new password and signs the user out
// everywhere (sessions, OAuth/refresh tokens, pending grants) with a
// back-channel logout to registered clients.

import { randomBase64url, randomId, sha256Hex } from "./crypto";
import { hashPasswordForEnv } from "./passwords";
import { signOutEverywhere } from "./session";
import type { WaitUntilCtx } from "../types";

export const PASSWORD_RESET_TTL_SECONDS = 30 * 60;

export interface IssuedResetLink {
  token: string;
  expires_at: number;
}

/** Mint a reset token for `userId`, invalidating earlier unused ones. */
export async function issuePasswordResetToken(
  db: D1Database,
  userId: string,
  createdBy: string | null,
  ttlSeconds: number = PASSWORD_RESET_TTL_SECONDS,
): Promise<IssuedResetLink> {
  const token = randomBase64url(32);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + ttlSeconds;
  await db.batch([
    db
      .prepare(
        "UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
      )
      .bind(now, userId),
    db
      .prepare(
        "INSERT INTO password_reset_tokens (id, user_id, token_hash, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        randomId(),
        userId,
        await sha256Hex(token),
        createdBy,
        now,
        expiresAt,
      ),
  ]);
  return { token, expires_at: expiresAt };
}

/** The account a token would reset, or null when invalid/expired/used.
 *  Does not consume the token (the reset page checks before rendering). */
export async function peekPasswordResetToken(
  db: D1Database,
  token: string,
): Promise<{ user_id: string; username: string; expires_at: number } | null> {
  if (!token) return null;
  const now = Math.floor(Date.now() / 1000);
  return db
    .prepare(
      `SELECT t.user_id AS user_id, u.username AS username, t.expires_at AS expires_at
         FROM password_reset_tokens t
         JOIN users u ON u.id = t.user_id AND u.kind = 'user'
        WHERE t.token_hash = ? AND t.used_at IS NULL AND t.expires_at > ?`,
    )
    .bind(await sha256Hex(token), now)
    .first<{ user_id: string; username: string; expires_at: number }>();
}

/**
 * Consume a token and set the new password. The claim is a single atomic
 * UPDATE ... WHERE used_at IS NULL, so two concurrent submissions cannot
 * both succeed. On success every session and refresh token of the user is
 * revoked (signOutEverywhere, password write in the same batch).
 * Returns the user id, or null when the token is invalid/expired/used.
 */
export async function consumePasswordResetToken(
  env: Env,
  ctx: WaitUntilCtx,
  token: string,
  newPassword: string,
): Promise<string | null> {
  if (!token) return null;
  const now = Math.floor(Date.now() / 1000);
  const claimed = await env.DB.prepare(
    `UPDATE password_reset_tokens SET used_at = ?
      WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
      RETURNING user_id`,
  )
    .bind(now, await sha256Hex(token), now)
    .first<{ user_id: string }>();
  if (!claimed) return null;

  const hash = await hashPasswordForEnv(env, newPassword);
  const setPassword = env.DB.prepare(
    "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
  ).bind(hash, now, claimed.user_id);
  await signOutEverywhere(env, ctx, claimed.user_id, null, [setPassword]);
  return claimed.user_id;
}
