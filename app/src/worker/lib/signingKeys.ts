// Signing-key storage: the RS256 keypair(s) for ID/logout tokens and SAML,
// and the HS256 secret for browser-session JWTs. Both live in KV_SESSIONS.
//
// Private material is envelope-encrypted with SECRETS_KEY (AES-GCM, see
// secretCrypto.ts) before it touches KV: a KV read alone no longer yields a
// usable signing key. Legacy plaintext values (written before this module)
// are read compatibly and rewritten encrypted on first read when
// SECRETS_KEY is bound; without the binding the legacy plaintext path keeps
// working (and stays plaintext — bind SECRETS_KEY to close that).
//
// Rotation: rotateRsaKeyPair mints a fresh active key and demotes the old
// one to verify-only ("previous") until its retire_at. JWKS publishes the
// active key plus every unexpired previous key, so tokens signed before the
// rotation keep verifying at relying parties during the grace window.
// Expired previous keys are pruned (and their encrypted private halves
// dropped) on the next read.

import { randomId } from "./crypto";
import {
  decryptSecret,
  encryptSecret,
  isEncryptedSecret,
  isSecretsKeyConfigured,
} from "./secretCrypto";

const JWT_SECRET_KEY = "system:jwt_secret";
const RSA_KEYPAIR_KEY = "system:rsa_keypair";

/** Default overlap between a rotated-out key and its replacement. Longer
 *  than any ID/logout token lifetime, so no live token loses its key. */
export const SIGNING_KEY_GRACE_SECONDS = 7 * 24 * 60 * 60;

export async function getJwtSecret(env: Env): Promise<string> {
  const kv = env.KV_SESSIONS;
  const existing = await kv.get(JWT_SECRET_KEY);
  if (existing) {
    if (isEncryptedSecret(existing)) {
      const plain = await decryptSecret(env, existing);
      if (!plain) throw new Error("Stored JWT secret could not be decrypted");
      return plain;
    }
    // Legacy plaintext: migrate to envelope encryption when possible.
    if (isSecretsKeyConfigured(env)) {
      const wrapped = await encryptSecret(env, existing);
      if (wrapped) await kv.put(JWT_SECRET_KEY, wrapped);
    }
    return existing;
  }
  const secret = randomId(32);
  const stored = isSecretsKeyConfigured(env)
    ? await encryptSecret(env, secret)
    : secret;
  await kv.put(JWT_SECRET_KEY, stored ?? secret);
  return secret;
}

// ─── RSA keypair(s) for ID token signing (RS256 / JWKS) ─────────────────────

interface StoredKey {
  kid: string;
  publicKeyJwk: JsonWebKey;
  /** AES-GCM ciphertext of the private JWK JSON, or (legacy / no
   *  SECRETS_KEY) the private JWK object itself. */
  privateKeyJwk: string | JsonWebKey;
  /** Previous keys only: unix seconds after which the key is dropped. */
  retire_at?: number;
}

interface StoredKeySet {
  v: 2;
  active: StoredKey;
  previous: StoredKey[];
}

export interface RsaKeyPair {
  kid: string;
  publicKey: CryptoKey;
  privateKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
}

export interface SigningKeyStatus {
  active_kid: string;
  previous: { kid: string; retire_at: number }[];
  private_keys_encrypted: boolean;
  secrets_key_configured: boolean;
}

async function generateStoredKey(env: Env): Promise<StoredKey> {
  const keyPair = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const [publicKeyJwk, privateKeyJwk] = (await Promise.all([
    crypto.subtle.exportKey("jwk", keyPair.publicKey),
    crypto.subtle.exportKey("jwk", keyPair.privateKey),
  ])) as [JsonWebKey, JsonWebKey];
  return {
    kid: crypto.randomUUID(),
    publicKeyJwk,
    privateKeyJwk: await wrapPrivateKey(env, privateKeyJwk),
  };
}

async function wrapPrivateKey(
  env: Env,
  privateKeyJwk: JsonWebKey,
): Promise<string | JsonWebKey> {
  if (!isSecretsKeyConfigured(env)) return privateKeyJwk;
  const wrapped = await encryptSecret(env, JSON.stringify(privateKeyJwk));
  if (!wrapped) throw new Error("Failed to encrypt signing private key");
  return wrapped;
}

async function unwrapPrivateKey(
  env: Env,
  stored: string | JsonWebKey,
): Promise<JsonWebKey> {
  if (typeof stored !== "string") return stored;
  const plain = await decryptSecret(env, stored);
  if (!plain) throw new Error("Stored signing private key is unreadable");
  return JSON.parse(plain) as JsonWebKey;
}

function isPlaintextPrivate(key: StoredKey): boolean {
  return typeof key.privateKeyJwk !== "string";
}

/**
 * Load the stored key set, normalizing the legacy single-key plaintext
 * shape into the v2 set. Rewrites KV when normalization, plaintext
 * migration, or expiry pruning changed anything and SECRETS_KEY is bound
 * (without it, a rewrite would keep plaintext anyway, so the legacy bytes
 * are left untouched until the binding appears).
 */
async function loadKeySet(env: Env): Promise<StoredKeySet> {
  const kv = env.KV_SESSIONS;
  const raw = await kv.get(RSA_KEYPAIR_KEY);
  if (!raw) {
    const set: StoredKeySet = {
      v: 2,
      active: await generateStoredKey(env),
      previous: [],
    };
    await kv.put(RSA_KEYPAIR_KEY, JSON.stringify(set));
    return set;
  }
  const parsed = JSON.parse(raw) as Partial<StoredKeySet> & Partial<StoredKey>;
  let set: StoredKeySet;
  let dirty = false;
  if (parsed.v === 2 && parsed.active) {
    set = { v: 2, active: parsed.active, previous: parsed.previous ?? [] };
  } else if (parsed.kid && parsed.publicKeyJwk && parsed.privateKeyJwk) {
    // Legacy shape: one plaintext keypair, no version marker.
    set = {
      v: 2,
      active: {
        kid: parsed.kid,
        publicKeyJwk: parsed.publicKeyJwk,
        privateKeyJwk: parsed.privateKeyJwk,
      },
      previous: [],
    };
    dirty = true;
  } else {
    throw new Error("Stored signing keypair is malformed");
  }

  const now = Math.floor(Date.now() / 1000);
  const livePrevious = set.previous.filter(
    (k) => !k.retire_at || k.retire_at > now,
  );
  if (livePrevious.length !== set.previous.length) dirty = true;
  set.previous = livePrevious;

  if ([set.active, ...set.previous].some(isPlaintextPrivate)) dirty = true;

  if (dirty && isSecretsKeyConfigured(env)) {
    for (const key of [set.active, ...set.previous]) {
      if (isPlaintextPrivate(key)) {
        key.privateKeyJwk = await wrapPrivateKey(
          env,
          key.privateKeyJwk as JsonWebKey,
        );
      }
    }
    await kv.put(RSA_KEYPAIR_KEY, JSON.stringify(set));
  }
  return set;
}

/** The active signing keypair (new tokens are signed with this key). */
export async function getRsaKeyPair(env: Env): Promise<RsaKeyPair> {
  const { active } = await loadKeySet(env);
  const privateKeyJwk = await unwrapPrivateKey(env, active.privateKeyJwk);
  const [publicKey, privateKey] = await Promise.all([
    crypto.subtle.importKey(
      "jwk",
      active.publicKeyJwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      true,
      ["verify"],
    ),
    crypto.subtle.importKey(
      "jwk",
      privateKeyJwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      true,
      ["sign"],
    ),
  ]);
  return {
    kid: active.kid,
    publicKey,
    privateKey,
    publicKeyJwk: active.publicKeyJwk,
  };
}

/** Every public key JWKS should publish: active first, then unexpired
 *  previous (verify-only) keys. */
export async function getRsaPublicKeys(
  env: Env,
): Promise<{ kid: string; publicKeyJwk: JsonWebKey }[]> {
  const set = await loadKeySet(env);
  return [set.active, ...set.previous].map((k) => ({
    kid: k.kid,
    publicKeyJwk: k.publicKeyJwk,
  }));
}

export async function signingKeyStatus(env: Env): Promise<SigningKeyStatus> {
  const set = await loadKeySet(env);
  return {
    active_kid: set.active.kid,
    previous: set.previous.map((k) => ({
      kid: k.kid,
      retire_at: k.retire_at ?? 0,
    })),
    private_keys_encrypted: ![set.active, ...set.previous].some(
      isPlaintextPrivate,
    ),
    secrets_key_configured: isSecretsKeyConfigured(env),
  };
}

/**
 * Rotate the signing key: mint a new active key, demote the current one to
 * verify-only for `graceSeconds`, and keep any still-live previous keys.
 * Refuses without SECRETS_KEY — rotating into another plaintext private key
 * would not improve anything and would churn relying parties.
 */
export async function rotateRsaKeyPair(
  env: Env,
  graceSeconds: number = SIGNING_KEY_GRACE_SECONDS,
): Promise<{ kid: string; previous_kid: string; retire_at: number }> {
  if (!isSecretsKeyConfigured(env)) {
    throw new Error("SECRETS_KEY binding is required to rotate signing keys");
  }
  const set = await loadKeySet(env);
  const retireAt = Math.floor(Date.now() / 1000) + graceSeconds;
  const previous: StoredKey = { ...set.active, retire_at: retireAt };
  const next: StoredKeySet = {
    v: 2,
    active: await generateStoredKey(env),
    previous: [previous, ...set.previous],
  };
  await env.KV_SESSIONS.put(RSA_KEYPAIR_KEY, JSON.stringify(next));
  return {
    kid: next.active.kid,
    previous_kid: previous.kid,
    retire_at: retireAt,
  };
}
