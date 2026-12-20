/**
 * @vitest-environment node
 *
 * Activation gate, callback redirects, and the activation action.
 * These tests use stand-in clients. They do not contact Supabase Auth.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACTIVATION_CHECK_FAILED_MESSAGE,
  applyRequestGates,
  safeCallbackPath,
} from "@/lib/auth/activation-access";
import { decideHomeSession, loginErrorMessage } from "@/lib/auth/employment-access";

const USER_ID = "44444444-4444-4444-8444-444444444444";
const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG = "22222222-2222-4222-8222-222222222222";
const PASSWORD = { password: "HorseBattery1", confirmPassword: "HorseBattery1" };

const state = vi.hoisted(() => ({
  user: { id: "44444444-4444-4444-8444-444444444444", email: "person@example.com" } as { id: string; email: string } | null,
  authError: null as { message: string } | null,
  blocked: false,
  checkError: null as { message: string } | null,
  profile: {
    id: "44444444-4444-4444-8444-444444444444",
    organization_id: "11111111-1111-4111-8111-111111111111",
    status: "invited",
    email: "person@example.com",
    role: "employee",
    first_name: "Pat",
    last_name: "Lee",
  } as Record<string, unknown> | null,
  profileError: null as { message: string } | null,
  employee: {
    organization_id: "11111111-1111-4111-8111-111111111111",
    employment_status: "invited",
  } as { organization_id: string; employment_status: string } | null,
  employeeError: null as { message: string } | null,
  passwordError: null as { message: string } | null,
  activationError: null as { code: string; message: string } | null,
  exchangeError: null as { message: string } | null,
  calls: [] as string[],
  signOut: vi.fn(async (_options?: { scope?: "global" | "local" | "others" }) => ({ error: null })),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    const error = new Error("NEXT_REDIRECT");
    (error as Error & { digest: string }).digest = `NEXT_REDIRECT;replace;${url};307;`;
    throw error;
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: state.user }, error: state.authError }),
      updateUser: async () => {
        state.calls.push("updateUser");
        return { data: { user: state.user }, error: state.passwordError };
      },
      signOut: (options?: { scope?: "global" | "local" | "others" }) => {
        state.calls.push("signOut");
        return state.signOut(options);
      },
      exchangeCodeForSession: async () => {
        state.calls.push("exchangeCodeForSession");
        return { data: { session: state.exchangeError ? null : {} }, error: state.exchangeError };
      },
    },
    rpc: async (fn: string) => {
      state.calls.push(fn);
      if (fn === "auth_employee_access_blocked") {
        if (state.checkError) return { data: null, error: state.checkError };
        return { data: state.blocked, error: null };
      }
      if (fn === "activate_invited_profile") {
        return { data: null, error: state.activationError };
      }
      return { data: null, error: { message: "unexpected rpc" } };
    },
    from: (table: string) => {
      const filters: Array<{ column: string; value: string }> = [];
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          filters.push({ column, value });
          return query;
        },
        maybeSingle: async () => {
          if (table === "profiles") {
            state.calls.push(`profiles:${filters.map((filter) => filter.value).join(",")}`);
            if (state.profileError) return { data: null, error: state.profileError };
            const requestedId = filters.find((filter) => filter.column === "id")?.value;
            if (!state.profile || requestedId !== state.profile.id) return { data: null, error: null };
            return { data: state.profile, error: null };
          }
          if (table === "organizations") {
            return { data: { id: ORG, name: "Northwind", slug: "northwind", status: "active" }, error: null };
          }
          if (table === "employees") {
            state.calls.push(`employees:${filters.map((filter) => `${filter.column}=${filter.value}`).join(",")}`);
            if (state.employeeError) return { data: null, error: state.employeeError };
            const org = filters.find((filter) => filter.column === "organization_id")?.value;
            const userId = filters.find((filter) => filter.column === "user_id")?.value;
            if (!state.employee || state.employee.organization_id !== org || userId !== USER_ID) {
              return { data: null, error: null };
            }
            return { data: state.employee, error: null };
          }
          return { data: null, error: null };
        },
      };
      return query;
    },
  }),
}));

import { GET } from "@/app/(auth)/auth/callback/route";
import { activateAccount } from "@/features/auth/actions/activation.actions";
import { requireAuth } from "@/lib/auth/server";

beforeEach(() => {
  state.user = { id: USER_ID, email: "person@example.com" };
  state.authError = null;
  state.blocked = false;
  state.checkError = null;
  state.profile = {
    id: USER_ID,
    organization_id: ORG,
    status: "invited",
    email: "person@example.com",
    role: "employee",
    first_name: "Pat",
    last_name: "Lee",
  };
  state.profileError = null;
  state.employee = { organization_id: ORG, employment_status: "invited" };
  state.employeeError = null;
  state.passwordError = null;
  state.activationError = null;
  state.exchangeError = null;
  state.calls = [];
  state.signOut.mockClear();
});

describe("activation request gate", () => {
  it("sends an invited user away from protected routes and keeps activation available", () => {
    expect(applyRequestGates({
      hasUser: true,
      pathname: "/dashboard/employees",
      blocked: false,
      checkFailed: false,
      activation: "invited",
    })).toEqual({ kind: "activate" });
    expect(applyRequestGates({
      hasUser: true,
      pathname: "/activate-account",
      blocked: false,
      checkFailed: false,
      activation: "invited",
    })).toEqual({ kind: "next" });
    expect(applyRequestGates({
      hasUser: true,
      pathname: "/auth/callback",
      blocked: false,
      checkFailed: false,
      activation: "invited",
    })).toEqual({ kind: "next" });
  });

  it("applies the same activation gate to every role", () => {
    expect(applyRequestGates({
      hasUser: true,
      pathname: "/dashboard",
      blocked: false,
      checkFailed: false,
      activation: "invited",
    })).toEqual({ kind: "activate" });
  });

  it("lets an activated user through to permitted routes", () => {
    expect(applyRequestGates({
      hasUser: true,
      pathname: "/dashboard/team",
      blocked: false,
      checkFailed: false,
      activation: "allowed",
    })).toEqual({ kind: "next" });
    expect(applyRequestGates({
      hasUser: true,
      pathname: "/login",
      blocked: false,
      checkFailed: false,
      activation: "allowed",
    })).toEqual({ kind: "dashboard" });
  });

  it("keeps suspended and offboarded users signed out ahead of activation", () => {
    expect(applyRequestGates({
      hasUser: true,
      pathname: "/activate-account",
      blocked: true,
      checkFailed: false,
      activation: "invited",
    })).toEqual({ kind: "login", reason: "employment-access" });
    expect(applyRequestGates({
      hasUser: true,
      pathname: "/dashboard",
      blocked: true,
      checkFailed: false,
      activation: "allowed",
    })).toEqual({ kind: "login", reason: "employment-access" });
  });

  it("fails closed when activation status cannot be verified", () => {
    expect(applyRequestGates({
      hasUser: true,
      pathname: "/dashboard",
      blocked: false,
      checkFailed: false,
      activation: "unknown",
    })).toEqual({ kind: "login", reason: "activation-check" });
    expect(loginErrorMessage("activation-check")).toBe(ACTIVATION_CHECK_FAILED_MESSAGE);
  });

  it("sends an invited home session to activation unless employment access blocks it", () => {
    expect(decideHomeSession({
      hasSession: true,
      hasProfile: true,
      blocked: false,
      checkFailed: false,
      activation: "invited",
    })).toEqual({ kind: "activate" });
    expect(decideHomeSession({
      hasSession: true,
      hasProfile: true,
      blocked: true,
      checkFailed: false,
      activation: "invited",
    })).toEqual({ kind: "login", reason: "employment-access" });
  });
});

describe("auth callback redirects", () => {
  const origin = "http://localhost:3000";

  it("accepts a same-origin relative path", () => {
    expect(safeCallbackPath("/activate-account", origin)).toBe("/activate-account");
    expect(safeCallbackPath("/dashboard/employees?tab=1", origin)).toBe("/dashboard/employees?tab=1");
  });

  it.each([
    "https://evil.example/phish",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "%2F%2Fevil.example",
    "http://localhost:3000/activate-account",
    "/activate-account\n/login",
  ])("rejects %s", (next) => {
    expect(safeCallbackPath(next, origin)).toBe("/dashboard");
  });

  it("does not follow next when the code exchange fails", async () => {
    state.exchangeError = { message: "code expired" };
    const response = await GET(new Request(`${origin}/auth/callback?code=expired&next=https://evil.example`));
    expect(response.headers.get("location")).toBe(`${origin}/login?error=auth-callback`);
    expect(response.headers.get("location")).not.toContain("evil.example");
  });

  it("does not treat a missing code as a successful redirect", async () => {
    const response = await GET(new Request(`${origin}/auth/callback?next=/dashboard`));
    expect(response.headers.get("location")).toBe(`${origin}/login?error=auth-callback`);
    expect(state.calls).not.toContain("exchangeCodeForSession");
  });

  it("sends a successful invitation exchange to the activation path", async () => {
    const response = await GET(new Request(`${origin}/auth/callback?code=ok&next=%2Factivate-account`));
    expect(response.headers.get("location")).toBe(`${origin}/activate-account`);
  });
});

describe("activateAccount", () => {
  it("sets the password and activates only the signed-in invited profile", async () => {
    const result = await activateAccount(PASSWORD);
    expect(result).toEqual({ success: true, message: "Your account is active." });
    expect(state.calls).toContain("updateUser");
    expect(state.calls.indexOf("updateUser")).toBeLessThan(state.calls.indexOf("activate_invited_profile"));
    expect(state.calls.some((call) => call.startsWith(`employees:user_id=${USER_ID},organization_id=${ORG}`))).toBe(true);
  });

  it("activates an invited administrator the same way as an employee", async () => {
    state.profile = { ...state.profile, role: "organization_admin" };
    const result = await activateAccount(PASSWORD);
    expect(result.success).toBe(true);
    expect(state.calls).toContain("activate_invited_profile");
  });

  it("rejects an invalid session before setting a password", async () => {
    state.user = null;
    state.authError = { message: "session missing" };
    const result = await activateAccount(PASSWORD);
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/invalid or has expired/i);
    expect(state.calls).not.toContain("updateUser");
    expect(state.calls).not.toContain("activate_invited_profile");
  });

  it("does not activate when the password update fails", async () => {
    state.passwordError = { message: "password is too weak" };
    const result = await activateAccount(PASSWORD);
    expect(result.success).toBe(false);
    expect(state.calls).toContain("updateUser");
    expect(state.calls).not.toContain("activate_invited_profile");
  });

  it("rejects a password that misses the stated rules", async () => {
    const result = await activateAccount({ password: "short", confirmPassword: "short" });
    expect(result).toEqual({ success: false, message: "Password does not meet requirements." });
    expect(state.calls).not.toContain("updateUser");
  });

  it("does not activate an employee linked to another organization", async () => {
    state.employee = { organization_id: OTHER_ORG, employment_status: "invited" };
    const result = await activateAccount(PASSWORD);
    expect(result).toEqual({ success: false, message: "This invitation cannot be activated." });
    expect(state.calls).not.toContain("updateUser");
    expect(state.calls).not.toContain("activate_invited_profile");
  });

  it("keeps a suspended invited employee blocked", async () => {
    state.employee = { organization_id: ORG, employment_status: "suspended" };
    const result = await activateAccount(PASSWORD);
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/suspended or offboarded/i);
    expect(state.calls).toContain("signOut");
    expect(state.calls).not.toContain("updateUser");
  });

  it("does not change the password when activation is repeated for an active profile", async () => {
    state.profile = { ...state.profile, status: "active" };
    const result = await activateAccount(PASSWORD);
    expect(result).toEqual({ success: true, message: "This account is already active." });
    expect(state.calls).not.toContain("updateUser");
    expect(state.calls).not.toContain("activate_invited_profile");
  });

  it("reports an unfinished activation when the status update fails after the password is saved", async () => {
    state.activationError = { code: "23514", message: "profile is not awaiting activation" };
    const result = await activateAccount(PASSWORD);
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/password was saved/i);
    expect(state.calls).toContain("updateUser");
  });
});

describe("requireAuth activation gate", () => {
  it("redirects an invited user away from protected server rendering", async () => {
    await expect(requireAuth()).rejects.toMatchObject({
      digest: expect.stringContaining("/activate-account"),
    });
  });

  it("allows an activated user into protected server rendering", async () => {
    state.profile = { ...state.profile, status: "active" };
    const session = await requireAuth();
    expect(session.profile?.status).toBe("active");
    expect(session.role).toBe("employee");
  });

  it("still signs out a suspended user before activation", async () => {
    state.blocked = true;
    await expect(requireAuth()).rejects.toMatchObject({
      digest: expect.stringContaining("/login?error=employment-access"),
    });
    expect(state.signOut).toHaveBeenCalledWith({ scope: "global" });
  });
});
