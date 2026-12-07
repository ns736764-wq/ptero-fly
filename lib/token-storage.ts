import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function tokenKey() {
  const secret = process.env.PTERO_TOKEN_SECRET;
  if (!secret || secret.trim().length < 32) throw Error("Token encryption key unavailable");
  return createHash("sha256").update(secret).digest();
}

type TokenOwner = { userId: string; id: string; panel: string; identifier: string };

function context({ userId, id, panel, identifier }: TokenOwner) {
  return Buffer.from(JSON.stringify([userId, id, panel, identifier]));
}

export function encryptToken(token: string, owner: TokenOwner) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", tokenKey(), iv);
  cipher.setAAD(context(owner));
  const data = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const parts = [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64url"));
  return "v1." + parts.join(".");
}

export function decryptToken(value: string, owner: TokenOwner): string {
  if (value.startsWith("ptlc_") || value.startsWith("ptla_")) return value;
  const [version, nonce, tag, data, ...extra] = value.split(".");
  if (version !== "v1" || !nonce || !tag || !data || extra.length) throw Error("Invalid stored token");
  const decipher = createDecipheriv("aes-256-gcm", tokenKey(), Buffer.from(nonce, "base64url"), { authTagLength: 16 });
  decipher.setAAD(context(owner));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}
