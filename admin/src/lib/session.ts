// Edge-safe (used by middleware): no Node-only imports here.
import { SignJWT, jwtVerify } from "jose";

export const COOKIE = "dineease_admin";
export const SESSION_DAYS = 7;

const secret = () => process.env.SESSION_SECRET ?? "";
const key = () => new TextEncoder().encode(secret());

export const sessionConfigured = () => secret().length >= 32;

export async function createSession(): Promise<string> {
  return new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(key());
}

export async function verifySession(token: string | undefined): Promise<boolean> {
  if (!token || !sessionConfigured()) return false;
  try {
    await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return true;
  } catch {
    return false;
  }
}
