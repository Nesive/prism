// ML-DSA-65 keypair management (NIST FIPS 204 — post-quantum signatures)
// The 32-byte seed is stored in KV envelope-encrypted with SECRETS_KEY
// (legacy plaintext seeds are migrated on first read); the full keypair is
// derived on demand.

import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { bufToBase64url, base64urlToBuf } from "./crypto";
import {
  decryptSecret,
  encryptSecret,
  isEncryptedSecret,
  isSecretsKeyConfigured,
} from "./secretCrypto";

const KV_SEED_KEY = "system:ml_dsa65_v1_seed";

export interface MLDSAKey {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
  /** Base64url-encoded SHA-256 prefix of the public key — stable key ID for JWKS */
  kid: string;
}

async function deriveKid(publicKey: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new Uint8Array(publicKey));
  return bufToBase64url(new Uint8Array(hash)).slice(0, 22);
}

export async function getMLDSAKey(env: Env): Promise<MLDSAKey> {
  const kv = env.KV_SESSIONS;
  const existing = await kv.get(KV_SEED_KEY);
  let seed: Uint8Array;

  if (existing && isEncryptedSecret(existing)) {
    const plain = await decryptSecret(env, existing);
    if (!plain) throw new Error("Stored ML-DSA seed could not be decrypted");
    seed = base64urlToBuf(plain);
  } else if (existing) {
    // Legacy plaintext seed: migrate to envelope encryption when possible.
    seed = base64urlToBuf(existing);
    if (isSecretsKeyConfigured(env)) {
      const wrapped = await encryptSecret(env, existing);
      if (wrapped) await kv.put(KV_SEED_KEY, wrapped);
    }
  } else {
    seed = crypto.getRandomValues(new Uint8Array(32));
    const encoded = bufToBase64url(seed);
    const stored = isSecretsKeyConfigured(env)
      ? await encryptSecret(env, encoded)
      : encoded;
    await kv.put(KV_SEED_KEY, stored ?? encoded);
  }

  const { secretKey, publicKey } = ml_dsa65.keygen(seed);
  const kid = await deriveKid(publicKey);
  return { publicKey, secretKey, kid };
}
