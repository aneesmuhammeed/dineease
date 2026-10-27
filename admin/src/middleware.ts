import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, verifySession } from "@/lib/session";

export async function middleware(req: NextRequest) {
  const authed = await verifySession(req.cookies.get(COOKIE)?.value);
  const onLogin = req.nextUrl.pathname === "/login";

  if (!authed && !onLogin) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  if (authed && onLogin) {
    return NextResponse.redirect(new URL("/", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
