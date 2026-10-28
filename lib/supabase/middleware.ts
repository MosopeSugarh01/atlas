import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { Database } from "@/types/database.types";
import { applyRequestGates, type ActivationState } from "@/lib/auth/activation-access";
import { readEmploymentAccess } from "@/lib/auth/employment-access";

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

  let blocked = false;
  let checkFailed = false;
  let activation: ActivationState = "allowed";
  if (user) {
    const access = await readEmploymentAccess(supabase);
    blocked = access.blocked;
    checkFailed = access.checkFailed;
    if (!blocked && !checkFailed) {
      activation = await readProfileActivation(supabase as unknown as ProfileStatusReader, user.id);
    }
    if (blocked || checkFailed || activation === "unknown") {
      // Global sign-out revokes refresh tokens and clears this response's
      // cookies. It does not invalidate an access JWT that a client already
      // copied; the restrictive RLS policies cover that window.
      await supabase.auth.signOut({ scope: "global" });
    }
  }

  const decision = applyRequestGates({
    hasUser: Boolean(user),
    pathname: request.nextUrl.pathname,
    blocked,
    checkFailed,
    activation,
  });

  if (decision.kind === "login") {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (decision.reason) url.searchParams.set("error", decision.reason);
    else url.searchParams.set("redirect", request.nextUrl.pathname);
    return redirectWithSessionCookies(url, response);
  }

  if (decision.kind === "activate") {
    const url = request.nextUrl.clone();
    url.pathname = "/activate-account";
    url.search = "";
    return redirectWithSessionCookies(url, response);
  }

  if (decision.kind === "dashboard") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return redirectWithSessionCookies(url, response);
  }

  return response;
}

type ProfileStatusReader = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        maybeSingle: () => PromiseLike<{
          data: { status?: string } | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
};

async function readProfileActivation(
  supabase: ProfileStatusReader,
  userId: string
): Promise<ActivationState> {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("status")
      .eq("id", userId)
      .maybeSingle();
    if (error) {
      console.error("[activation check]", error.message);
      return "unknown";
    }
    if (!data) return "allowed";
    return data.status === "invited" ? "invited" : "allowed";
  } catch (error) {
    console.error("[activation check]", error);
    return "unknown";
  }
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
