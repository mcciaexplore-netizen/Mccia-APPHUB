import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Identity and bank details are encrypted before they reach the database (AES-256-GCM), with a key only the server has:
 *
 *   HR_DATA_KEY   a long random secret (e.g. `openssl rand -base64 32`). Keep it safe and never change it: data saved with one key cannot be
 *                 read with another. Without it, identity and bank details can be neither saved nor shown.
 *
 * Stored as "v1:<iv>:<tag>:<ciphertext>", each part base64.
 */

export class HrCryptoError extends Error {}

function key(): Buffer {
  const secret = (process.env.HR_DATA_KEY ?? "").trim();
  if (secret.length < 16) throw new HrCryptoError("Identity and bank details need HR_DATA_KEY set on the server (a long random secret). Ask the Support Admin.");
  return createHash("sha256").update(secret).digest();
}

export const hrCryptoConfigured = () => (process.env.HR_DATA_KEY ?? "").trim().length >= 16;

export function encryptJson(value: unknown): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), body.toString("base64")].join(":");
}

export function decryptJson<T>(stored: string): T {
  const [v, iv, tag, body] = stored.split(":");
  if (v !== "v1" || !iv || !tag || body == null) throw new HrCryptoError("This record is not in a form the App Hub can read.");
  try {
    const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(body, "base64")), d.final()]).toString("utf8")) as T;
  } catch (e) {
    if (e instanceof HrCryptoError) throw e;
    throw new HrCryptoError("These details could not be decrypted: HR_DATA_KEY is not the key they were saved with.");
  }
}
