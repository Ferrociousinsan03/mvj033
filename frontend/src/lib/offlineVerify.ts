/**
 * Fully offline paper verification, using the Web Crypto API. Once a
 * centre has cached the signed token, the server's public key, and
 * their downloaded paper's bytes, everything here runs with ZERO
 * network calls — this is the actual code an exam centre's browser
 * would run during the exam with no internet connection.
 */

export interface TokenPayload {
  exam_id: string;
  paper_id: string;
  centre_id: string;
  version: number;
  sha256_hash: string;
  valid_from: string;
  valid_until: string;
}

function canonicalize(payload: TokenPayload): string {
  return JSON.stringify(payload, Object.keys(payload).sort());
}

async function importRsaPublicKey(pem: string): Promise<CryptoKey> {
  const pemBody = pem
    .replace('-----BEGIN PUBLIC KEY-----', '')
    .replace('-----END PUBLIC KEY-----', '')
    .replace(/\s+/g, '');
  const binary = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey(
    'spki',
    binary,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
}

export async function verifySha256(fileBytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', fileBytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export type VerifyResult = 'valid' | 'invalid' | 'tampered' | 'expired';

export async function offlineVerify(params: {
  publicKeyPem: string;
  tokenPayload: TokenPayload;
  signatureBase64: string;
  fileBytes: ArrayBuffer;
  checkAt?: Date;
}): Promise<{ result: VerifyResult; computedHash: string; signatureValid: boolean; withinWindow: boolean; hashMatches: boolean }> {
  const { publicKeyPem, tokenPayload, signatureBase64, fileBytes, checkAt = new Date() } = params;

  const computedHash = await verifySha256(fileBytes);

  const key = await importRsaPublicKey(publicKeyPem);
  const canonical = new TextEncoder().encode(canonicalize(tokenPayload));
  const signatureBytes = Uint8Array.from(atob(signatureBase64), (c) => c.charCodeAt(0));

  let signatureValid = false;
  try {
    signatureValid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signatureBytes, canonical);
  } catch {
    signatureValid = false;
  }

  const withinWindow =
    checkAt >= new Date(tokenPayload.valid_from) && checkAt <= new Date(tokenPayload.valid_until);
  const hashMatches = computedHash === tokenPayload.sha256_hash;

  let result: VerifyResult;
  if (!signatureValid) result = 'invalid';
  else if (!hashMatches) result = 'tampered';
  else if (!withinWindow) result = 'expired';
  else result = 'valid';

  return { result, computedHash, signatureValid, withinWindow, hashMatches };
}
