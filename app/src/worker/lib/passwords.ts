// Env-aware password hashing: applies the SECRETS_KEY pepper when bound.
// Route handlers use these instead of crypto.ts hashPassword/verifyPassword
// directly so no call site can forget the pepper.

import {
  hashPassword,
  passwordHashNeedsUpgrade,
  verifyPassword,
} from "./crypto";
import { pepperPassword } from "./secretCrypto";

/** Hash a new password. Peppered format whenever SECRETS_KEY is bound. */
export async function hashPasswordForEnv(
  env: Env,
  password: string,
): Promise<string> {
  return hashPassword(password, await pepperPassword(env, password));
}

export interface PasswordCheck {
  ok: boolean;
  /** The stored hash is in the legacy unpeppered format and a pepper is
   *  available: rewrite it with hashPasswordForEnv after a full sign-in. */
  needsUpgrade: boolean;
}

/** Verify against either format (legacy hashes keep working). */
export async function verifyPasswordForEnv(
  env: Env,
  password: string,
  stored: string,
): Promise<PasswordCheck> {
  const pepper = await pepperPassword(env, password);
  const ok = await verifyPassword(password, stored, pepper);
  return {
    ok,
    needsUpgrade: ok && passwordHashNeedsUpgrade(stored, pepper !== null),
  };
}
