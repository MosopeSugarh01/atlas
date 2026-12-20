/**
 * Cookie copying used by middleware sign-out redirects.
 * This does not call Supabase Auth and does not prove a browser stored the
 * Set-Cookie header. It checks that Next's response cookies keep every
 * deletion, including Max-Age=0, when a redirect replaces the response.
 */
import { describe, expect, it } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { applyMiddlewareCookies, redirectWithSessionCookies } from "@/lib/supabase/middleware";

describe("middleware sign-out cookies", () => {
  it("keeps every cleared cookie on a single response", () => {
    const request = new NextRequest("http://localhost/");
    const response = applyMiddlewareCookies(request, [
      { name: "sb-access-token", value: "", options: { maxAge: 0, path: "/" } },
      { name: "sb-access-token.0", value: "", options: { maxAge: 0, path: "/", httpOnly: true } },
    ]);
    const serialized = response.headers.getSetCookie();
    expect(serialized.filter((cookie) => cookie.includes("Max-Age=0"))).toHaveLength(2);
    expect(serialized.some((cookie) => cookie.startsWith("sb-access-token="))).toBe(true);
    expect(serialized.some((cookie) => cookie.startsWith("sb-access-token.0="))).toBe(true);
  });

  it("copies sign-out cookies onto the login redirect", () => {
    const session = NextResponse.next();
    session.cookies.set({ name: "sb-access-token", value: "", maxAge: 0, path: "/" });
    session.cookies.set({ name: "sb-refresh-token", value: "", maxAge: 0, path: "/", httpOnly: true });

    const redirect = redirectWithSessionCookies(
      new URL("http://localhost/login?error=employment-access"),
      session
    );

    expect(redirect.headers.get("location")).toBe("http://localhost/login?error=employment-access");
    const serialized = redirect.headers.getSetCookie();
    expect(serialized.filter((cookie) => cookie.includes("Max-Age=0"))).toHaveLength(2);
    expect(serialized.some((cookie) => cookie.startsWith("sb-access-token="))).toBe(true);
    expect(serialized.some((cookie) => cookie.startsWith("sb-refresh-token="))).toBe(true);
    expect(serialized.some((cookie) => cookie.includes("HttpOnly"))).toBe(true);
  });
});
