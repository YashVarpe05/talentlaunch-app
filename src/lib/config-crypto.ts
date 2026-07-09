import crypto from "crypto";

const ENCRYPTION_PREFIX = "v1";

function base64url(input: Buffer): string {
  return input.toString("base64url");
}

function fromBase64url(input: string): Buffer {
  return Buffer.from(input, "base64url");
}

export function resolveConfigEncryptionKey(raw = process.env.CONFIG_ENCRYPTION_KEY): Buffer | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const candidates = [
    Buffer.from(trimmed, "base64"),
    /^[a-f0-9]{64}$/i.test(trimmed) ? Buffer.from(trimmed, "hex") : null,
    Buffer.from(trimmed),
  ];
  for (const candidate of candidates) {
    if (candidate && candidate.length === 32) return candidate;
  }
  return null;
}

export function encryptConfigSecret(value: string, rawKey = process.env.CONFIG_ENCRYPTION_KEY): string {
  const key = resolveConfigEncryptionKey(rawKey);
  if (!key) throw new Error("CONFIG_ENCRYPTION_KEY must be a 32-byte base64, hex, or raw string.");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [ENCRYPTION_PREFIX, base64url(iv), base64url(tag), base64url(encrypted)].join(":");
}

export function decryptConfigSecret(payload: string, rawKey = process.env.CONFIG_ENCRYPTION_KEY): string {
  const key = resolveConfigEncryptionKey(rawKey);
  if (!key) throw new Error("CONFIG_ENCRYPTION_KEY must be a 32-byte base64, hex, or raw string.");
  const [version, ivRaw, tagRaw, encryptedRaw] = payload.split(":");
  if (version !== ENCRYPTION_PREFIX || !ivRaw || !tagRaw || !encryptedRaw) {
    throw new Error("Unsupported encrypted config secret format.");
  }
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, fromBase64url(ivRaw));
  decipher.setAuthTag(fromBase64url(tagRaw));
  return Buffer.concat([
    decipher.update(fromBase64url(encryptedRaw)),
    decipher.final(),
  ]).toString("utf8");
}

export function maskSecret(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.length <= 8) return "****";
  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}

export function secretFingerprint(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}
