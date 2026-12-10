import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  // Only /login is public: there is no register page, so every
  // other route needs a signed-in user.
  const isAuthRoute = pathname.startsWith("/login");

  const allCookies = request.cookies.getAll();
  const hasAuthCookie = allCookies.some(
    (c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"),
  );

  // Fast path 1: unauthenticated request to the public login page.
  if (!hasAuthCookie && isAuthRoute) {
    return NextResponse.next({ request });
  }

  // Fast path 2: unauthenticated request to a protected route.
  if (!hasAuthCookie && !isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // NOTE: a cookie NAME proves nothing (cookies can be stale,
  // forged, or logged-out server-side), so every request that
  // reaches this point is validated with getUser() below.

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Fail CLOSED when the Supabase env is missing: protected routes
  // redirect to /login; the login page gets a plain 500
  // (redirecting /login to /login would loop).
  if (!supabaseUrl || !supabaseAnonKey) {
    console.error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY",
    );
    if (isAuthRoute) {
      return new NextResponse(
        "Server configuration error: Supabase is not configured.",
        { status: 500 },
      );
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
      },
    },
  });

  // Verify the session JWT locally with getClaims() when possible
  // (asymmetric signing keys — no network round trip per request,
  // which matters because this runs on every navigation AND every
  // link prefetch). Fall back to getUser() when claims cannot be
  // verified locally. An expired session is refreshed by the
  // getSession() call inside getClaims, and the refreshed cookies
  // are written through setAll above.
  let user: { id: string } | null = null;
  try {
    const { data, error } = await supabase.auth.getClaims();
    if (!error && data?.claims?.sub) user = { id: data.claims.sub };
  } catch {
    user = null;
  }
  if (!user) {
    const {
      data: { user: networkUser },
    } = await supabase.auth.getUser();
    user = networkUser;
  }

  // Protect all routes except /login.
  if (!user && !isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Signed-in user visiting /login goes to the dashboard.
  if (user && isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
