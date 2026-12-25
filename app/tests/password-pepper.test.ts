import { beforeEach, describe, expect, test } from "bun:test";
import {
  hashPassword,
  passwordHashNeedsUpgrade,
  verifyPassword,
} from "../src/worker/lib/crypto";
import {
  hashPasswordForEnv,
  verifyPasswordForEnv,
} from "../src/worker/lib/passwords";
import { resetSecretKeyCache } from "../src/worker/lib/secretCrypto";
import { bufToBase64url } from "../src/worker/lib/crypto";

const MASTER_KEY = bufToBase64url(new Uint8Array(32).fill(9));
const OTHER_KEY = bufToBase64url(new Uint8Array(32).fill(3));

function makeEnv(key: string | null): Env {
  return (key
    ? { SECRETS_KEY: { get: async () => key } }
    : {}) as unknown as Env;
}

beforeEach(() => resetSecretKeyCache());

describe("password pepper", () => {
  test("new hashes use the peppered format when SECRETS_KEY is bound", async () => {
    const stored = await hashPasswordForEnv(
      makeEnv(MASTER_KEY),
      "correct horse",
    );
    expect(stored).toStartWith("pbkdf2p1:");
    const check = await verifyPasswordForEnv(
      makeEnv(MASTER_KEY),
      "correct horse",
      stored,
    );
    expect(check).toEqual({ ok: true, needsUpgrade: false });
    const wrong = await verifyPasswordForEnv(
      makeEnv(MASTER_KEY),
      "wrong horse",
      stored,
    );
    expect(wrong.ok).toBe(false);
  });

  test("a peppered hash does not verify under a different key or none", async () => {
    const stored = await hashPasswordForEnv(
      makeEnv(MASTER_KEY),
      "correct horse",
    );
    resetSecretKeyCache();
    expect(
      (await verifyPasswordForEnv(makeEnv(OTHER_KEY), "correct horse", stored))
        .ok,
    ).toBe(false);
    resetSecretKeyCache();
    expect(
      (await verifyPasswordForEnv(makeEnv(null), "correct horse", stored)).ok,
    ).toBe(false);
  });

  test("legacy hashes verify and are flagged for transparent upgrade", async () => {
    const legacy = await hashPassword("correct horse");
    expect(legacy).toStartWith("pbkdf2:");
    expect(passwordHashNeedsUpgrade(legacy, true)).toBe(true);
    expect(passwordHashNeedsUpgrade(legacy, false)).toBe(false);

    const check = await verifyPasswordForEnv(
      makeEnv(MASTER_KEY),
      "correct horse",
      legacy,
    );
    expect(check).toEqual({ ok: true, needsUpgrade: true });

    // The upgraded hash verifies in the new format and needs no upgrade.
    const upgraded = await hashPasswordForEnv(
      makeEnv(MASTER_KEY),
      "correct horse",
    );
    expect(
      await verifyPasswordForEnv(
        makeEnv(MASTER_KEY),
        "correct horse",
        upgraded,
      ),
    ).toEqual({ ok: true, needsUpgrade: false });
  });

  test("without SECRETS_KEY, hashing falls back to the legacy format", async () => {
    const stored = await hashPasswordForEnv(makeEnv(null), "correct horse");
    expect(stored).toStartWith("pbkdf2:");
    expect(await verifyPassword("correct horse", stored)).toBe(true);
    expect(
      (await verifyPasswordForEnv(makeEnv(null), "correct horse", stored)).ok,
    ).toBe(true);
  });
});
