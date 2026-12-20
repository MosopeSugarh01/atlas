import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { Database } from "@/types/database.types";
import { decideRequestGate, readEmploymentAccess } from "@/lib/auth/employment-access";

type MutableCookie = {
  name: string;
  value: string;
  options?: CookieOptions;
};

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://mock-supabase.atlas.local";
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "mock-anon-key";

  const supabase = createServerClient<Database>(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: MutableCookie[]) {
          // One response receives every cookie. Rebuilding the response inside
          // a per-cookie setter drops every Set-Cookie except the last one,
          // which is how a multi-chunk sign-out was losing cookies on redirect.
          response = applyMiddlewareCookies(request, cookiesToSet);
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let hasUser = Boolean(user);
  if (user) {
    const access = await readEmploymentAccess(supabase);
    if (access.blocked || access.checkFailed) {
      // Global sign-out revokes refresh tokens and clears this response's
      // cookies. It does not invalidate an access JWT that a client already
      // copied; the restrictive RLS policies cover that window.
      await supabase.auth.signOut({ scope: "global" });
      hasUser = false;
      const decision = decideRequestGate({
        hasUser: true,
        pathname: request.nextUrl.pathname,
        blocked: access.blocked,
        checkFailed: access.checkFailed,
      });
      if (decision.kind === "login") {
        const url = request.nextUrl.clone();
        url.pathname = "/login";
        url.search = "";
        if (decision.reason) url.searchParams.set("error", decision.reason);
        return redirectWithSessionCookies(url, response);
      }
      return response;
    }
  }

  const decision = decideRequestGate({
    hasUser,
    pathname: request.nextUrl.pathname,
    blocked: false,
    checkFailed: false,
  });

  if (decision.kind === "login") {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("redirect", request.nextUrl.pathname);
    return redirectWithSessionCookies(url, response);
  }

  if (decision.kind === "dashboard") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return redirectWithSessionCookies(url, response);
  }

  return response;
}

export function applyMiddlewareCookies(request: NextRequest, cookiesToSet: MutableCookie[]) {
  cookiesToSet.forEach(({ name, value }) => {
    request.cookies.set(name, value);
  });
  // Copy into a standard Headers object. NextResponse.next rejects the request
  // unless headers is a Headers instance, and a per-cookie rebuild used to drop
  // every Set-Cookie except the last.
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    headers.set(key, value);
  });
  const response = NextResponse.next({
    request: {
      headers,
    },
  });
  cookiesToSet.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, options);
  });
  return response;
}

export function redirectWithSessionCookies(url: URL, sessionResponse: NextResponse) {
  const redirectResponse = NextResponse.redirect(url);
  sessionResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  return redirectResponse;
}
