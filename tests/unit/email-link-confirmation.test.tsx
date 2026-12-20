/**
 * Invitation email links: the landing page, the verification action, the
 * request gate, and the email templates that must point at them.
 * The Auth client is a stand-in. These tests do not contact Supabase Auth.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { applyRequestGates } from "@/lib/auth/activation-access";
import { EMAIL_LINK_PATH, EMAIL_LINK_TYPES, parseEmailLink } from "@/lib/auth/email-link";

const mocks = vi.hoisted(() => ({
  verifyOtp: vi.fn(),
  createClient: vi.fn(),
}));

class RedirectSignal extends Error {
  constructor(public readonly url: string) {
    super(`redirect:${url}`);
  }
}

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

import ConfirmEmailLinkPage from "@/app/(auth)/auth/confirm/page";
import { confirmEmailLink } from "@/features/auth/actions/email-link.actions";

const TOKEN_HASH = "9f2c1e7a4b6d8035c1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0";
const LOGIN_ERROR = "/login?error=auth-callback";

function form(values: Record<string, string | undefined>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) data.set(key, value);
  }
  return data;
}

async function destinationOf(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    if (error instanceof RedirectSignal) return error.url;
    throw error;
  }
  throw new Error("Expected a redirect.");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.verifyOtp.mockResolvedValue({ data: { user: { id: "user" }, session: {} }, error: null });
  mocks.createClient.mockReturnValue({ auth: { verifyOtp: mocks.verifyOtp } });
});

describe("parseEmailLink", () => {
  it.each(["invite", "email", "magiclink"])("accepts a %s link", (type) => {
    expect(parseEmailLink({ tokenHash: TOKEN_HASH, type })).toEqual({ tokenHash: TOKEN_HASH, type });
  });

  it("accepts a token hash with the pkce_ prefix Supabase adds for PKCE requests", () => {
    expect(parseEmailLink({ tokenHash: `pkce_${TOKEN_HASH}`, type: "email" })).not.toBeNull();
  });

  it.each(["recovery", "signup", "email_change", "sms", "", "INVITE", undefined, null])(
    "rejects type %j",
    (type) => {
      expect(parseEmailLink({ tokenHash: TOKEN_HASH, type })).toBeNull();
    }
  );

  it.each([
    undefined,
    null,
    "",
    "short",
    "a".repeat(257),
    `${TOKEN_HASH} `,
    `${TOKEN_HASH}&type=recovery`,
    `${TOKEN_HASH}/../x`,
    "https://evil.example/aaaaaaaaaaaaaaaa",
    [TOKEN_HASH, TOKEN_HASH],
  ])("rejects token hash %j", (tokenHash) => {
    expect(parseEmailLink({ tokenHash, type: "invite" })).toBeNull();
  });

  it("rejects a repeated type parameter", () => {
    expect(parseEmailLink({ tokenHash: TOKEN_HASH, type: ["invite", "recovery"] })).toBeNull();
  });
});

describe("invitation link landing page", () => {
  it("shows a continue button and does not verify the link when it is opened", () => {
    render(ConfirmEmailLinkPage({ searchParams: { token_hash: TOKEN_HASH, type: "invite" } }));

    expect(screen.getByRole("button", { name: /Continue/ })).toBeTruthy();
    expect(document.querySelector<HTMLInputElement>('input[name="token_hash"]')?.value).toBe(TOKEN_HASH);
    expect(document.querySelector<HTMLInputElement>('input[name="type"]')?.value).toBe("invite");
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { token_hash: TOKEN_HASH },
    { type: "invite" },
    { token_hash: TOKEN_HASH, type: "recovery" },
    { token_hash: "short", type: "invite" },
    { code: "pkce-code" },
  ])("sends %j to the login notice", async (searchParams) => {
    expect(await destinationOf(() => ConfirmEmailLinkPage({ searchParams }))).toBe(LOGIN_ERROR);
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
  });
});

describe("confirmEmailLink", () => {
  it("verifies the token hash and sends the user to activation", async () => {
    const destination = await destinationOf(() =>
      confirmEmailLink(form({ token_hash: TOKEN_HASH, type: "invite" }))
    );

    expect(destination).toBe("/activate-account");
    expect(mocks.verifyOtp).toHaveBeenCalledTimes(1);
    expect(mocks.verifyOtp).toHaveBeenCalledWith({ token_hash: TOKEN_HASH, type: "invite" });
  });

  it("verifies a sign-in link with its own type", async () => {
    const destination = await destinationOf(() =>
      confirmEmailLink(form({ token_hash: TOKEN_HASH, type: "email" }))
    );

    expect(destination).toBe("/activate-account");
    expect(mocks.verifyOtp).toHaveBeenCalledWith({ token_hash: TOKEN_HASH, type: "email" });
  });

  it("sends an expired or used link to the login notice", async () => {
    mocks.verifyOtp.mockResolvedValue({
      data: { user: null, session: null },
      error: { code: "otp_expired", status: 403, message: "Email link is invalid or has expired" },
    });

    expect(
      await destinationOf(() => confirmEmailLink(form({ token_hash: TOKEN_HASH, type: "invite" })))
    ).toBe(LOGIN_ERROR);
  });

  it("sends a failed verification request to the login notice", async () => {
    mocks.verifyOtp.mockRejectedValue(new Error("fetch failed"));

    expect(
      await destinationOf(() => confirmEmailLink(form({ token_hash: TOKEN_HASH, type: "invite" })))
    ).toBe(LOGIN_ERROR);
  });

  it.each([
    { type: "invite" },
    { token_hash: TOKEN_HASH },
    { token_hash: TOKEN_HASH, type: "recovery" },
    { token_hash: TOKEN_HASH, type: "signup" },
    { token_hash: "short", type: "invite" },
  ])("does not contact Auth for %j", async (values) => {
    expect(await destinationOf(() => confirmEmailLink(form(values)))).toBe(LOGIN_ERROR);
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
  });

  it.each(["next", "redirect_to", "redirectTo"])("ignores a %s value in the request", async (key) => {
    const ok = await destinationOf(() =>
      confirmEmailLink(form({ token_hash: TOKEN_HASH, type: "invite", [key]: "https://evil.example/phish" }))
    );
    expect(ok).toBe("/activate-account");

    mocks.verifyOtp.mockResolvedValue({ data: { user: null, session: null }, error: { code: "otp_expired" } });
    const failed = await destinationOf(() =>
      confirmEmailLink(form({ token_hash: TOKEN_HASH, type: "invite", [key]: "https://evil.example/phish" }))
    );
    expect(failed).toBe(LOGIN_ERROR);
  });
});

describe("request gate for the invitation link page", () => {
  const gate = (input: { hasUser: boolean; activation: "allowed" | "invited" | "unknown"; blocked?: boolean }) =>
    applyRequestGates({
      hasUser: input.hasUser,
      pathname: EMAIL_LINK_PATH,
      blocked: input.blocked ?? false,
      checkFailed: false,
      activation: input.activation,
    });

  it("is reachable without a session", () => {
    expect(gate({ hasUser: false, activation: "allowed" })).toEqual({ kind: "next" });
  });

  it("is reachable by an invited user who still has a session from an earlier link", () => {
    expect(gate({ hasUser: true, activation: "invited" })).toEqual({ kind: "next" });
  });

  it("does not let an invited user reach other pages", () => {
    expect(
      applyRequestGates({
        hasUser: true,
        pathname: "/auth/confirm/anything",
        blocked: false,
        checkFailed: false,
        activation: "invited",
      })
    ).toEqual({ kind: "activate" });
  });

  it("still signs out a suspended or offboarded employee", () => {
    expect(gate({ hasUser: true, activation: "invited", blocked: true })).toEqual({
      kind: "login",
      reason: "employment-access",
    });
  });
});

describe("email templates", () => {
  const template = (name: string) =>
    readFileSync(path.resolve(__dirname, "../../supabase/templates", name), "utf8");
  const hrefs = (html: string) =>
    Array.from(html.matchAll(/href="([^"]*)"/g), (match) => match[1]);

  it.each([
    ["invite.html", "invite"],
    ["magic_link.html", "email"],
  ])("%s links to the confirmation page with the token hash", (name, type) => {
    const html = template(name);

    expect(hrefs(html)).toEqual([
      `{{ .SiteURL }}${EMAIL_LINK_PATH}?token_hash={{ .TokenHash }}&type=${type}`,
    ]);
    expect((EMAIL_LINK_TYPES as readonly string[]).includes(type)).toBe(true);
    // The default link returns the session in the URL fragment, which the
    // server cannot read.
    expect(html).not.toContain("ConfirmationURL");
  });

  it("are the templates the local Supabase stack is configured to send", () => {
    const config = readFileSync(path.resolve(__dirname, "../../supabase/config.toml"), "utf8");
    expect(config).toContain('content_path = "./supabase/templates/invite.html"');
    expect(config).toContain('content_path = "./supabase/templates/magic_link.html"');
  });
});
