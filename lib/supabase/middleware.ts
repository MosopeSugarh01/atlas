import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { Database } from "@/types/database.types";
import { decideRequestGate, readEmploymentAccess } from "@/lib/auth/employment-access";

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
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value,
            ...options,
          });
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          response.cookies.set({
            name,
            value,
            ...options,
          });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value: "",
            ...options,
          });
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          response.cookies.set({
            name,
            value: "",
            ...options,
          });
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
    return NextResponse.redirect(url);
  }

  if (decision.kind === "dashboard") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return response;
}

function redirectWithSessionCookies(url: URL, sessionResponse: NextResponse) {
  const redirectResponse = NextResponse.redirect(url);
  sessionResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  return redirectResponse;
}
