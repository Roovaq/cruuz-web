import { NextResponse, type NextRequest } from "next/server";

// Dedicated isolated acceptance deployment; never merge this proxy to production.
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/") return NextResponse.redirect(new URL("/data-deletion", request.url));
  const allow = ["/data-deletion", "/privacy", "/terms", "/api/data-deletion", "/api/data-deletion/status", "/favicon.ico"];
  if (!allow.includes(path) && !path.startsWith("/_next/") && !path.startsWith("/assets/")) {
    return new NextResponse("Isolated privacy acceptance preview", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
  }
  const response = NextResponse.next();
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
