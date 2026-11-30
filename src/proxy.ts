import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "./server/session";

const PROTECTED = ["/dashboard", "/tickets"];
const AUTH_PAGES = ["/login", "/register"];

// Optimistic check only: pages and route handlers still verify the session
// against the database before reading or writing any data.
export default async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);

  const isProtected = PROTECTED.some((p) => path === p || path.startsWith(`${p}/`));
  if (isProtected && !session) {
    const url = new URL("/login", req.nextUrl);
    url.searchParams.set("next", path);
    return NextResponse.redirect(url);
  }

  if (AUTH_PAGES.includes(path) && session) {
    return NextResponse.redirect(new URL("/tickets", req.nextUrl));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
