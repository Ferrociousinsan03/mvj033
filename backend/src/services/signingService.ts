import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

let cachedPrivateKey: string | null = null;
let cachedPublicKey: string | null = null;

function resolveKeyPath(envVar: string, fallback: string): string {
  const configured = process.env[envVar];
  const relative = configured ?? fallback;
  return path.resolve(__dirname, '../..', relative);
}

/**
 * Loads a PEM key either from a base64-encoded environment variable
 * (used in deployed environments like Render, where the repo doesn't
 * carry the keys/ directory) or from a local file path (used in dev).
 * Checking the env var first means production never depends on the
 * keys/ folder existing in the deployed filesystem at all.
 */
function loadKey(base64EnvVar: string, pathEnvVar: string, pathFallback: string): string {
  const base64Value = process.env[base64EnvVar];
  if (base64Value) {
    return Buffer.from(base64Value, 'base64').toString('utf8');
  }
  return fs.readFileSync(resolveKeyPath(pathEnvVar, pathFallback), 'utf8');
}

export function getPrivateKey(): string {
  if (!cachedPrivateKey) {
    cachedPrivateKey = loadKey('RSA_PRIVATE_KEY_BASE64', 'RSA_PRIVATE_KEY_PATH', './keys/private.pem');
  }
  return cachedPrivateKey;
}

export function getPublicKey(): string {
  if (!cachedPublicKey) {
    cachedPublicKey = loadKey('RSA_PUBLIC_KEY_BASE64', 'RSA_PUBLIC_KEY_PATH', './keys/public.pem');
  }
  return cachedPublicKey;
}

export interface AuthorizationTokenPayload {
  exam_id: string;
  paper_id: string;
  centre_id: string;
  version: number;
  sha256_hash: string;
  valid_from: string;
  valid_until: string;
}

/**
 * Deterministically serializes the payload (sorted keys) before signing,
 * so sign and verify always hash byte-identical input regardless of
 * object key insertion order on either side.
 */
function canonicalize(payload: AuthorizationTokenPayload): string {
  return JSON.stringify(payload, Object.keys(payload).sort());
}

export function signPayload(payload: AuthorizationTokenPayload): string {
  const canonical = canonicalize(payload);
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(canonical);
  signer.end();
  return signer.sign(getPrivateKey(), 'base64');
}

/**
 * Verifies an RSA-SHA256 signature against a payload using only the
 * PUBLIC key. This is the exact function a verifying client (exam
 * centre, running fully offline with a locally cached public key) would
 * need to replicate — it has no dependency on network access, the
 * database, or the private key.
 */
export function verifySignature(payload: AuthorizationTokenPayload, signatureBase64: string): boolean {
  const canonical = canonicalize(payload);
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(canonical);
  verifier.end();
  try {
    return verifier.verify(getPublicKey(), signatureBase64, 'base64');
  } catch {
    return false;
  }
}
