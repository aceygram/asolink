// ============================================================
// AsoLink – Next.js Middleware
//
// Protects authenticated routes and redirects unauthenticated
// users to the login page. Also handles admin-only routes.
// ============================================================

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Routes that require authentication
const PROTECTED_ROUTES = ["/dashboard", "/create-event", "/onboarding"];

// Admin-only routes
const ADMIN_ROUTES = ["/admin"];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── Skip middleware for public API routes and static files ──
  if (
    pathname.startsWith("/api/paystack-webhook") || // Paystack webhooks skip auth
    pathname.startsWith("/_next") ||
    pathname.startsWith("/icons") ||
    pathname.match(/\.(ico|png|jpg|svg|webp|css|js)$/)
  ) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  // ── Create Supabase client with cookies ───────────────────
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // ── Refresh session (keeps JWT fresh) ─────────────────────
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // ── Protected route guard ─────────────────────────────────
  const isProtectedRoute = PROTECTED_ROUTES.some((route) =>
    pathname.startsWith(route)
  );

  if (isProtectedRoute && !user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirectTo", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // ── Admin route guard ─────────────────────────────────────
  const isAdminRoute = ADMIN_ROUTES.some((route) =>
    pathname.startsWith(route)
  );

  if (isAdminRoute) {
    if (!user) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
    // Check admin email (simple check; full RBAC via Supabase custom claims recommended)
    if (!process.env.ADMIN_EMAIL || user.email !== process.env.ADMIN_EMAIL) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  // ── Redirect logged-in users away from auth pages ─────────
  if (user && (pathname === "/login" || pathname === "/signup")) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
