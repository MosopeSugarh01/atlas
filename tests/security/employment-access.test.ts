/**
 * Employment-status access restriction.
 *
 * The pure helpers mirror public.auth_employee_access_blocked(). They do not
 * execute SQL. Database proof is sections 10 and 11 of
 * supabase/verification/phase2_stage1_verification.sql, run against PostgreSQL
 * after 20260105000000_phase2_employee_status_access.sql. Passing this file
 * does not prove row-level security.
 *
 * The session tests call the real requireAuth, loginWithEmail, and
 * updateEmployeeAction with a stand-in Supabase client. The access decision
 * those functions make is the RPC result, which is what the database helper
 * returns.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPLOYMENT_ACCESS_CHECK_FAILED_MESSAGE,
  EMPLOYMENT_ACCESS_DENIED_MESSAGE,
  decideHomeSession,
  decideRequestGate,
  employmentAccessAllowsUse,
  linkedEmploymentAccess,
  loginErrorMessage,
} from "@/lib/auth/employment-access";
import { requireAuth } from "@/lib/auth/server";
import { loginWithEmail } from "@/features/auth/actions/auth.actions";
import { updateEmployeeAction } from "@/features/employees/actions/employee.actions";
import { updateMyEmployeeProfileAction } from "@/features/employees/actions/self-service.actions";

const ORG = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const EMP = "e2222222-2222-2222-2222-222222222222";

const state = vi.hoisted(() => ({
  userId: "44444444-4444-4444-4444-444444444444",
  email: "emp-alpha@example.com",
  role: "employee" as "employee" | "hr_admin" | "organization_admin" | "manager",
  blocked: false,
  profileHidden: false,
  checkError: null as { message: string } | null,
  signInError: null as { message: string } | null,
  signOut: vi.fn(async (_options?: { scope?: "global" | "local" | "others" }) => ({ error: null })),
  mutations: [] as Array<{ table: string; op: string; payload?: unknown }>,
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    const error = new Error("NEXT_REDIRECT");
    (error as Error & { digest: string }).digest = `NEXT_REDIRECT;replace;${url};307;`;
    throw error;
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: () => undefined,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({
        data: { user: { id: state.userId, email: state.email } },
        error: null,
      }),
      signInWithPassword: async () => {
        if (state.signInError) return { data: { user: null }, error: state.signInError };
        return { data: { user: { id: state.userId, email: state.email }, session: { access_token: "jwt" } }, error: null };
      },
      signOut: (options?: { scope?: "global" | "local" | "others" }) => state.signOut(options),
    },
    rpc: async (fn: string) => {
      if (fn !== "auth_employee_access_blocked") {
        return { data: null, error: { message: `unexpected rpc ${fn}` } };
      }
      if (state.checkError) return { data: null, error: state.checkError };
      return { data: state.blocked, error: null };
    },
    from: (table: string) => {
      const query = {
        payload: undefined as unknown,
        select() {
          return query;
        },
        eq() {
          return query;
        },
        maybeSingle: async () => {
          if (table === "profiles") {
            if (state.profileHidden) return { data: null, error: null };
            return {
              data: {
                id: state.userId,
                organization_id: ORG,
                email: state.email,
                role: state.role,
                status: "active",
                first_name: "Eve",
                last_name: "Employee",
              },
              error: null,
            };
          }
          if (table === "organizations") {
            return { data: { id: ORG, name: "Alpha Co", slug: "alpha-co", status: "active" }, error: null };
          }
          return { data: null, error: null };
        },
        update(payload: unknown) {
          query.payload = payload;
          state.mutations.push({ table, op: "update", payload });
          return query;
        },
        insert(payload: unknown) {
          state.mutations.push({ table, op: "insert", payload });
          return query;
        },
        delete() {
          state.mutations.push({ table, op: "delete" });
          return query;
        },
        single: async () => ({
          data: { id: EMP, employee_number: "EMP-1", ...(query.payload as object) },
          error: null,
        }),
      };
      return query;
    },
  }),
}));

function redirectUrl(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "digest" in error) {
    const digest = String((error as { digest: unknown }).digest);
    const match = digest.match(/^NEXT_REDIRECT;replace;([^;]+);/);
    return match?.[1] ?? null;
  }
  return null;
}

beforeEach(() => {
  state.userId = "44444444-4444-4444-4444-444444444444";
  state.email = "emp-alpha@example.com";
  state.role = "employee";
  state.blocked = false;
  state.profileHidden = false;
  state.checkError = null;
  state.signInError = null;
  state.signOut.mockClear();
  state.mutations.length = 0;
});

describe("linked employment access rule", () => {
  it("allows an active employee", () => {
    expect(linkedEmploymentAccess(["active"])).toBe("allowed");
    expect(employmentAccessAllowsUse(["active"])).toBe(true);
  });

  it("allows invited and onboarding employees", () => {
    expect(linkedEmploymentAccess(["invited"])).toBe("allowed");
    expect(linkedEmploymentAccess(["onboarding"])).toBe("allowed");
  });

  it("blocks suspended and offboarded employees", () => {
    expect(linkedEmploymentAccess(["suspended"])).toBe("blocked");
    expect(linkedEmploymentAccess(["offboarded"])).toBe("blocked");
    expect(employmentAccessAllowsUse(["suspended"])).toBe(false);
    expect(employmentAccessAllowsUse(["offboarded"])).toBe(false);
  });

  it("blocks when any same-organization linked row is suspended or offboarded", () => {
    expect(linkedEmploymentAccess(["active", "offboarded"])).toBe("blocked");
  });

  it("does not block a user with no linked employee row", () => {
    expect(linkedEmploymentAccess([])).toBe("unlinked");
    expect(employmentAccessAllowsUse([])).toBe(true);
  });

  it("does not treat profiles.status as the access source", () => {
    expect(linkedEmploymentAccess(["active"])).toBe("allowed");
  });
});

describe("request gate", () => {
  it("sends an already authenticated suspended user to login on the next protected request", () => {
    expect(
      decideRequestGate({
        hasUser: true,
        pathname: "/dashboard/employees",
        blocked: true,
        checkFailed: false,
      })
    ).toEqual({ kind: "login", reason: "employment-access" });
  });

  it("sends an already authenticated offboarded user to login on the next protected request", () => {
    expect(
      decideRequestGate({
        hasUser: true,
        pathname: "/dashboard/profile",
        blocked: true,
        checkFailed: false,
      })
    ).toEqual({ kind: "login", reason: "employment-access" });
  });

  it("does not send a blocked user who is already signing in onward to the dashboard", () => {
    expect(
      decideRequestGate({
        hasUser: true,
        pathname: "/login",
        blocked: true,
        checkFailed: false,
      })
    ).toEqual({ kind: "login", reason: "employment-access" });
  });

  it("lets an active authenticated user into a protected page and away from login", () => {
    expect(
      decideRequestGate({
        hasUser: true,
        pathname: "/dashboard",
        blocked: false,
        checkFailed: false,
      })
    ).toEqual({ kind: "next" });
    expect(
      decideRequestGate({
        hasUser: true,
        pathname: "/login",
        blocked: false,
        checkFailed: false,
      })
    ).toEqual({ kind: "dashboard" });
  });

  it("still requires a session for protected pages", () => {
    expect(
      decideRequestGate({
        hasUser: false,
        pathname: "/dashboard/team",
        blocked: false,
        checkFailed: false,
      })
    ).toEqual({ kind: "login" });
  });

  it("sends a blocked session from the public home page to login", () => {
    expect(
      decideRequestGate({
        hasUser: true,
        pathname: "/",
        blocked: true,
        checkFailed: false,
      })
    ).toEqual({ kind: "login", reason: "employment-access" });
  });

  it("leaves an unauthenticated visitor on the public home page and on login", () => {
    expect(
      decideRequestGate({
        hasUser: false,
        pathname: "/",
        blocked: false,
        checkFailed: false,
      })
    ).toEqual({ kind: "next" });
    expect(
      decideRequestGate({
        hasUser: false,
        pathname: "/login",
        blocked: false,
        checkFailed: false,
      })
    ).toEqual({ kind: "next" });
    expect(
      decideRequestGate({
        hasUser: false,
        pathname: "/signup",
        blocked: false,
        checkFailed: false,
      })
    ).toEqual({ kind: "next" });
  });
});

describe("home session", () => {
  it("shows the public page to an anonymous visitor", () => {
    expect(
      decideHomeSession({
        hasSession: false,
        hasProfile: false,
        blocked: false,
        checkFailed: false,
      })
    ).toEqual({ kind: "marketing" });
  });

  it("sends an active member with a profile to the dashboard", () => {
    expect(
      decideHomeSession({
        hasSession: true,
        hasProfile: true,
        blocked: false,
        checkFailed: false,
      })
    ).toEqual({ kind: "dashboard" });
  });

  it("keeps an authenticated visitor with no profile and no block on the public page", () => {
    expect(
      decideHomeSession({
        hasSession: true,
        hasProfile: false,
        blocked: false,
        checkFailed: false,
      })
    ).toEqual({ kind: "marketing" });
  });

  it("sends a blocked session to login even when the profile row is hidden", () => {
    expect(
      decideHomeSession({
        hasSession: true,
        hasProfile: false,
        blocked: true,
        checkFailed: false,
      })
    ).toEqual({ kind: "login", reason: "employment-access" });
  });
});

describe("requireAuth employment gate", () => {
  it("allows an active employee through", async () => {
    const session = await requireAuth();
    expect(session.role).toBe("employee");
    expect(session.id).toBe(state.userId);
    expect(state.signOut).not.toHaveBeenCalled();
  });

  it("denies a suspended employee and revokes the refresh session", async () => {
    state.blocked = true;
    await expect(requireAuth()).rejects.toThrow("NEXT_REDIRECT");
    try {
      await requireAuth();
    } catch (error) {
      expect(redirectUrl(error)).toBe("/login?error=employment-access");
    }
    expect(state.signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("denies an offboarded employee on the next protected server request", async () => {
    state.blocked = true;
    state.role = "employee";
    await expect(requireAuth()).rejects.toMatchObject({
      digest: expect.stringContaining("/login?error=employment-access"),
    });
  });

  it("does not let a suspended HR admin or organization admin through on role", async () => {
    state.blocked = true;
    for (const role of ["hr_admin", "organization_admin"] as const) {
      state.role = role;
      state.signOut.mockClear();
      await expect(requireAuth()).rejects.toMatchObject({
        digest: expect.stringContaining("employment-access"),
      });
      expect(state.signOut).toHaveBeenCalledWith({ scope: "global" });
    }
  });

  it("allows an authenticated user when the database reports no blocking employee row", async () => {
    state.role = "organization_admin";
    state.userId = "88888888-8888-8888-8888-888888888888";
    state.blocked = false;
    const session = await requireAuth();
    expect(session.role).toBe("organization_admin");
    expect(state.signOut).not.toHaveBeenCalled();
  });

  it("restores access when the database stops reporting the block", async () => {
    state.blocked = true;
    await expect(requireAuth()).rejects.toThrow("NEXT_REDIRECT");
    state.blocked = false;
    state.signOut.mockClear();
    const session = await requireAuth();
    expect(session.id).toBe(state.userId);
    expect(state.signOut).not.toHaveBeenCalled();
  });

  it("signs out a blocked user whose profile row is hidden by row-level security", async () => {
    state.profileHidden = true;
    state.blocked = true;
    state.role = "organization_admin";
    await expect(requireAuth()).rejects.toMatchObject({
      digest: expect.stringContaining("/login?error=employment-access"),
    });
    expect(state.signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("does not sign out an authenticated user who has no profile and is not blocked", async () => {
    state.profileHidden = true;
    state.blocked = false;
    try {
      await requireAuth();
      throw new Error("expected redirect");
    } catch (error) {
      expect(redirectUrl(error)).toBe("/login");
    }
    expect(state.signOut).not.toHaveBeenCalled();
  });

  it("fails closed when the database check cannot be completed", async () => {
    state.checkError = { message: "function auth_employee_access_blocked() does not exist" };
    await expect(requireAuth()).rejects.toMatchObject({
      digest: expect.stringContaining("/login?error=employment-access-check"),
    });
    expect(state.signOut).toHaveBeenCalledWith({ scope: "global" });
  });
});

describe("login employment gate", () => {
  const credentials = { email: "emp-alpha@example.com", password: "correct-horse" };

  it("signs an active employee in", async () => {
    const result = await loginWithEmail(credentials);
    expect(result.success).toBe(true);
    expect(state.signOut).not.toHaveBeenCalled();
  });

  it("ends a new session when the linked employee is suspended", async () => {
    state.blocked = true;
    const result = await loginWithEmail(credentials);
    expect(result.success).toBe(false);
    expect(result.message).toBe(EMPLOYMENT_ACCESS_DENIED_MESSAGE);
    expect(state.signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("ends a new session when the linked employee is offboarded", async () => {
    state.blocked = true;
    state.role = "hr_admin";
    const result = await loginWithEmail(credentials);
    expect(result.success).toBe(false);
    expect(result.message).toBe(EMPLOYMENT_ACCESS_DENIED_MESSAGE);
    expect(result.message).not.toContain(state.email);
    expect(state.signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("does not leave a session when the check fails", async () => {
    state.checkError = { message: "connection refused" };
    const result = await loginWithEmail(credentials);
    expect(result.success).toBe(false);
    expect(result.message).toBe(EMPLOYMENT_ACCESS_CHECK_FAILED_MESSAGE);
    expect(state.signOut).toHaveBeenCalledWith({ scope: "global" });
  });
});

describe("status changes do not delete employee or role data", () => {
  const update = {
    id: EMP,
    employee_number: "EMP-1",
    first_name: "Eve",
    last_name: "Employee",
    email: "emp-alpha@example.com",
    employment_type: "full_time",
    employment_status: "suspended",
  };

  it("writes only the employee row when an active HR admin sets suspended", async () => {
    state.role = "hr_admin";
    state.userId = "22222222-2222-2222-2222-222222222222";
    state.blocked = false;
    const result = await updateEmployeeAction(update);
    expect(result.success).toBe(true);
    expect(state.mutations).toEqual([
      {
        table: "employees",
        op: "update",
        payload: expect.objectContaining({
          employee_number: "EMP-1",
          employment_status: "suspended",
        }),
      },
    ]);
    expect(state.signOut).not.toHaveBeenCalled();
  });

  it("does not apply a later update once that HR admin is suspended", async () => {
    state.role = "hr_admin";
    state.userId = "22222222-2222-2222-2222-222222222222";
    state.blocked = true;
    await expect(updateEmployeeAction(update)).rejects.toMatchObject({
      digest: expect.stringContaining("employment-access"),
    });
    expect(state.mutations).toEqual([]);
    expect(state.signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("does not apply self-service updates for an offboarded employee", async () => {
    state.blocked = true;
    await expect(
      updateMyEmployeeProfileAction({ phone: "08011111111" })
    ).rejects.toMatchObject({
      digest: expect.stringContaining("employment-access"),
    });
    expect(state.mutations).toEqual([]);
  });
});

describe("login notice", () => {
  it("maps the access error code to the public message", () => {
    expect(loginErrorMessage("employment-access")).toBe(EMPLOYMENT_ACCESS_DENIED_MESSAGE);
    expect(loginErrorMessage("employment-access-check")).toBe(EMPLOYMENT_ACCESS_CHECK_FAILED_MESSAGE);
    expect(loginErrorMessage(null)).toBeNull();
  });
});
