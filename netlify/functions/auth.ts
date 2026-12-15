import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type { UserProfile, UserRole } from "@rescuenet/shared-types";

const DEV_FALLBACK_SECRET = "dev-only-insecure-secret-change-in-production-32bytes";

function getJwtKey(): Uint8Array {
  const secret = process.env.JWT_SECRET_KEY || DEV_FALLBACK_SECRET;
  return new TextEncoder().encode(secret);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexHash] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(hexHash, "hex");
  if (derived.length !== target.length) return false;
  return crypto.timingSafeEqual(derived, target);
}

export async function createAccessToken(user: UserProfile): Promise<string> {
  const minutes = Number(process.env.JWT_ACCESS_TOKEN_EXPIRE_MINUTES || 60);
  return new SignJWT({
    sub: user.id,
    email: user.email,
    role: user.role,
    hospital_id: user.hospital_id,
    type: "access",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${minutes}m`)
    .sign(getJwtKey());
}

export async function createRefreshToken(user: UserProfile): Promise<string> {
  const days = Number(process.env.JWT_REFRESH_TOKEN_EXPIRE_DAYS || 7);
  return new SignJWT({
    sub: user.id,
    type: "refresh",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${days}d`)
    .sign(getJwtKey());
}

export async function verifyToken(token: string, expectedType: "access" | "refresh"): Promise<{ sub: string; role?: UserRole }> {
  const { payload } = await jwtVerify(token, getJwtKey(), { algorithms: ["HS256"] });
  if (payload.type !== expectedType || typeof payload.sub !== "string") {
    throw new Error("Invalid token type or subject");
  }
  return { sub: payload.sub, role: payload.role as UserRole | undefined };
}
