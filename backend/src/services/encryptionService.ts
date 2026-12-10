import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';

function getKey(): Buffer {
  const hex = process.env.AES_ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    throw new Error(
      'AES_ENCRYPTION_KEY must be a 64-char hex string (32 bytes) in backend/.env'
    );
  }
  return Buffer.from(hex, 'hex');
}

/**
 * Encrypts a buffer with AES-256-GCM. Returns the ciphertext (with the
 * 16-byte auth tag appended) and the IV used, so distribution packages
 * carry everything needed to decrypt except the key itself (which never
 * leaves the server — centres receive only the encrypted package plus,
 * separately, an authorization token in Phase 5 that doesn't grant the
 * AES key either; decryption in this phase happens server-side on
 * request from an authorized centre, not client-side).
 */
export function encryptBuffer(plaintext: Buffer): { ciphertext: Buffer; ivBase64: string } {
  const key = getKey();
  const iv = crypto.randomBytes(12); // 96-bit IV, standard for GCM
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: Buffer.concat([encrypted, authTag]),
    ivBase64: iv.toString('base64'),
  };
}

export function decryptBuffer(ciphertextWithTag: Buffer, ivBase64: string): Buffer {
  const key = getKey();
  const iv = Buffer.from(ivBase64, 'base64');

  const authTag = ciphertextWithTag.subarray(ciphertextWithTag.length - 16);
  const encrypted = ciphertextWithTag.subarray(0, ciphertextWithTag.length - 16);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}
