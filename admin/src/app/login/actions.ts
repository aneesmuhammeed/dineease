"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, SESSION_DAYS, createSession, sessionConfigured } from "@/lib/session";

export type LoginState = { error?: string };

const sha = (s: string) => createHash("sha256").update(s).digest();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const expected = process.env.ADMIN_PASSWORD ?? "";
  if (!expected || !sessionConfigured()) {
    return { error: "Server isn’t configured: set ADMIN_PASSWORD and a 32+ character SESSION_SECRET." };
  }

  const given = String(form.get("password") ?? "");
  const ok = timingSafeEqual(sha(given), sha(expected));
  if (!ok) {
    await sleep(800); // slows down guessing
    return { error: "Wrong password." };
  }

  (await cookies()).set(COOKIE, await createSession(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 3600,
  });
  redirect("/");
}

export async function logout() {
  (await cookies()).delete(COOKIE);
  redirect("/login");
}
