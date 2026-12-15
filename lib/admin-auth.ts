import {
  createHash,
  createHmac,
  timingSafeEqual,
} from "node:crypto";

export const ADMIN_SESSION_COOKIE = "luxury-sport-admin";
const SESSION_DURATION_SECONDS = 60 * 60 * 12;

function getMasterPassword(): string | null {
  const password = process.env.ADMIN_MASTER_PASSWORD;
  return password && password.length >= 12 ? password : null;
}

function getSigningSecret(): string | null {
  const configuredSecret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (configuredSecret !== undefined) {
    return configuredSecret.length >= 32 ? configuredSecret : null;
  }
  return getMasterPassword();
}

export function isAdminPasswordConfigured(): boolean {
  return getMasterPassword() !== null && getSigningSecret() !== null;
}

export function verifyAdminPassword(candidate: string): boolean {
  const password = getMasterPassword();
  if (!password || candidate.length > 1024) return false;

  const expected = createHash("sha256").update(password).digest();
  const received = createHash("sha256").update(candidate).digest();
  return timingSafeEqual(expected, received);
}

export function createAdminSessionToken(): string {
  const secret = getSigningSecret();
  if (!secret) throw new Error("La contraseña maestra no está configurada.");

  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS;
  const payload = String(expiresAt);
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${signature}`;
}

export function isValidAdminSession(token?: string): boolean {
  const secret = getSigningSecret();
  if (!secret || !token) return false;

  const [expiresAt, signature, extra] = token.split(".");
  if (!expiresAt || !signature || extra || !/^\d+$/.test(expiresAt)) {
    return false;
  }
  if (Number(expiresAt) <= Math.floor(Date.now() / 1000)) return false;

  const expected = createHmac("sha256", secret)
    .update(expiresAt)
    .digest();
  const received = Buffer.from(signature, "hex");
  return (
    received.length === expected.length &&
    timingSafeEqual(expected, received)
  );
}

export function getAdminSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  };
}
