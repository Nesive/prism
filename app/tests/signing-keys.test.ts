import { beforeEach, describe, expect, test } from "bun:test";
import { MemoryKv } from "./setup/d1";
import {
  getJwtSecret,
  getRsaKeyPair,
  getRsaPublicKeys,
  rotateRsaKeyPair,
  signingKeyStatus,
} from "../src/worker/lib/signingKeys";
import { resetSecretKeyCache } from "../src/worker/lib/secretCrypto";
import { bufToBase64url } from "../src/worker/lib/crypto";

const MASTER_KEY = bufToBase64url(new Uint8Array(32).fill(7));

function makeEnv(kv: MemoryKv, withKey = true): Env {
  return {
    KV_SESSIONS: kv,
    ...(withKey
      ? { SECRETS_KEY: { get: async () => MASTER_KEY } }
      : {}),
  } as unknown as Env;
}

async function legacyKeypairJson(): Promise<string> {
  const pair = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const [publicKeyJwk, privateKeyJwk] = await Promise.all([
    crypto.subtle.exportKey("jwk", pair.publicKey),
    crypto.subtle.exportKey("jwk", pair.privateKey),
  ]);
  return JSON.stringify({ kid: "legacy-kid", publicKeyJwk, privateKeyJwk });
}

beforeEach(() => resetSecretKeyCache());

describe("signing key storage", () => {
  test("fresh keypair is stored with an encrypted private half", async () => {
    const kv = new MemoryKv();
    const env = makeEnv(kv);
    const pair = await getRsaKeyPair(env);
    const stored = await kv.get("system:rsa_keypair");
    expect(stored).toBeTruthy();
    expect(stored!).toContain("__ENC_v1__");
    // No private JWK fields leak into KV.
    expect(stored!).not.toContain('"d":');
    expect(stored!).not.toContain('"p":');
    const status = await signingKeyStatus(env);
    expect(status.active_kid).toBe(pair.kid);
    expect(status.private_keys_encrypted).toBe(true);
  });

  test("legacy plaintext keypair is read and migrated to encrypted", async () => {
    const kv = new MemoryKv({
      "system:rsa_keypair": await legacyKeypairJson(),
    });
    const env = makeEnv(kv);
    const pair = await getRsaKeyPair(env);
    expect(pair.kid).toBe("legacy-kid");
    const stored = await kv.get("system:rsa_keypair");
    expect(stored!).toContain("__ENC_v1__");
    expect(stored!).not.toContain('"d":');
    // Still usable after migration (same kid, signs fine).
    const again = await getRsaKeyPair(env);
    expect(again.kid).toBe("legacy-kid");
    const sig = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      again.privateKey,
      new TextEncoder().encode("probe"),
    );
    expect(sig.byteLength).toBe(256);
  });

  test("without SECRETS_KEY the legacy plaintext path still works", async () => {
    const legacy = await legacyKeypairJson();
    const kv = new MemoryKv({ "system:rsa_keypair": legacy });
    const pair = await getRsaKeyPair(makeEnv(kv, false));
    expect(pair.kid).toBe("legacy-kid");
    // Untouched until a key is bound.
    expect(await kv.get("system:rsa_keypair")).toBe(legacy);
  });

  test("rotation keeps the old key in JWKS until its grace expires", async () => {
    const kv = new MemoryKv();
    const env = makeEnv(kv);
    const before = await getRsaKeyPair(env);
    const rotated = await rotateRsaKeyPair(env, 3600);
    expect(rotated.previous_kid).toBe(before.kid);
    expect(rotated.kid).not.toBe(before.kid);

    const active = await getRsaKeyPair(env);
    expect(active.kid).toBe(rotated.kid);
    const published = await getRsaPublicKeys(env);
    expect(published.map((k) => k.kid)).toEqual([rotated.kid, before.kid]);

    // Force the previous key past retirement: it drops out of JWKS and KV.
    const raw = JSON.parse((await kv.get("system:rsa_keypair"))!);
    raw.previous[0].retire_at = Math.floor(Date.now() / 1000) - 1;
    await kv.put("system:rsa_keypair", JSON.stringify(raw));
    const after = await getRsaPublicKeys(env);
    expect(after.map((k) => k.kid)).toEqual([rotated.kid]);
    expect(await kv.get("system:rsa_keypair")).not.toContain(before.kid);
  });

  test("rotation refuses without SECRETS_KEY", async () => {
    const kv = new MemoryKv();
    await expect(rotateRsaKeyPair(makeEnv(kv, false))).rejects.toThrow(
      "SECRETS_KEY",
    );
  });

  test("JWT secret is encrypted at rest and legacy values migrate", async () => {
    const kv = new MemoryKv({ "system:jwt_secret": "legacy-secret-value" });
    const env = makeEnv(kv);
    expect(await getJwtSecret(env)).toBe("legacy-secret-value");
    const stored = await kv.get("system:jwt_secret");
    expect(stored!).toStartWith("__ENC_v1__");
    expect(stored!).not.toContain("legacy-secret-value");
    expect(await getJwtSecret(env)).toBe("legacy-secret-value");

    const freshKv = new MemoryKv();
    const fresh = await getJwtSecret(makeEnv(freshKv));
    expect(fresh.length).toBeGreaterThan(32);
    expect(await freshKv.get("system:jwt_secret")).toStartWith("__ENC_v1__");
  });
});
