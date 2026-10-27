import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, verifySession } from "./session";

/** Pages: send the visitor to the login screen. Middleware already does this; this is the second lock. */
export async function requireAdmin() {
  const ok = await verifySession((await cookies()).get(COOKIE)?.value);
  if (!ok) redirect("/login");
}

/** Server actions: they are public POST endpoints, so each one must check the session itself. */
export async function assertAdmin() {
  const ok = await verifySession((await cookies()).get(COOKIE)?.value);
  if (!ok) throw new Error("Not signed in");
}
