import { NextResponse, type NextRequest } from "next/server";

/**
 * Chequeo optimista del admin: sin cookie de sesión, al login.
 * La verificación real (firma y usuario activo) la hace requireAdmin()
 * en cada página y acción.
 */
export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/admin/login")) return NextResponse.next();
  if (!request.cookies.has("n3d_admin")) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
