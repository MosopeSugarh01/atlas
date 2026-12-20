/**
 * @vitest-environment node
 *
 * Invitation provisioning tests. The Auth admin client is a stand-in.
 * These tests do not contact Supabase and do not send email.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/types/permissions.types";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth/server", () => ({
  requirePermission: mocks.requirePermission,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: mocks.createAdminClient,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { inviteEmployeeAction } from "@/features/employees/actions/employee-invitation.actions";

const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG = "22222222-2222-4222-8222-222222222222";
const EMPLOYEE_ID = "33333333-3333-4333-8333-333333333333";
const AUTH_ID = "44444444-4444-4444-8444-444444444444";
const EMAIL = "person@example.com";
const REDIRECT = "https://atlas.example/auth/callback?next=%2Factivate-account";

type AuthUser = { id: string; email: string; email_confirmed_at: string | null };

type AdminOptions = {
  lookup?: AuthUser[];
  lookupQueue?: Array<AuthUser[] | { error: { code: string } }>;
  lookupError?: { code: string } | null;
  provisionError?: { code: string; message: string } | null;
  profiles?: Record<string, { id: string; organization_id: string; status: string } | null>;
  links?: Record<string, { id: string } | null>;
  profileError?: { message: string } | null;
  linkError?: { message: string } | null;
  createResult?: { data: { user: { id: string } | null }; error: { code?: string; status?: number; message?: string } | null };
  inviteResult?: { data: { user: { id: string } | null }; error: { code?: string; status?: number } | null };
  signInLinkResult?: { data: { user: null; session: null }; error: { code?: string; status?: number } | null };
  signInLinkThrows?: boolean;
  deleteResult?: { data: { user: null }; error: { message: string } | null };
  createThrows?: boolean;
  provisionThrows?: boolean;
  inviteThrows?: boolean;
};

function employeeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: EMPLOYEE_ID,
    organization_id: ORG,
    user_id: null,
    email: EMAIL,
    employment_status: "active",
    ...overrides,
  };
}

function userClient(row: Record<string, unknown> | null, filters: Array<{ column: string; value: string }>, error: { message: string } | null = null) {
  const query = {
    select: () => query,
    eq: (column: string, value: string) => {
      filters.push({ column, value });
      return query;
    },
    maybeSingle: async () => ({ data: row, error }),
  };
  return { from: vi.fn(() => query) };
}

function adminClient(options: AdminOptions = {}) {
  const calls: string[] = [];
  const createAttrs: unknown[] = [];
  const inviteCalls: Array<{ email: string; redirectTo?: string }> = [];
  const deleteCalls: Array<{ id: string; soft: boolean }> = [];
  const signInLinkCalls: unknown[] = [];
  const provisionArgs: unknown[] = [];
  let lookupIndex = 0;

  const admin = {
    calls,
    createAttrs,
    inviteCalls,
    deleteCalls,
    signInLinkCalls,
    provisionArgs,
    rpc: vi.fn(async (fn: string, args: Record<string, string>) => {
      calls.push(fn);
      if (fn === "lookup_auth_user_by_email") {
        const queued = options.lookupQueue?.[lookupIndex];
        lookupIndex += 1;
        if (queued && "error" in queued) return { data: null, error: queued.error };
        if (queued) return { data: queued, error: null };
        return { data: options.lookup ?? [], error: options.lookupError ?? null };
      }
      if (fn === "provision_employee_invitation") {
        provisionArgs.push(args);
        if (options.provisionThrows) throw new Error("provision unavailable");
        return { data: null, error: options.provisionError ?? null };
      }
      return { data: null, error: { code: "unknown", message: "unexpected rpc" } };
    }),
    from: vi.fn((table: string) => ({
      select: () => ({
        eq: (_column: string, value: string) => ({
          maybeSingle: async () => {
            if (table === "profiles") {
              return {
                data: options.profiles?.[value] ?? null,
                error: options.profileError ?? null,
              };
            }
            return {
              data: options.links?.[value] ?? null,
              error: options.linkError ?? null,
            };
          },
        }),
      }),
    })),
    auth: {
      signInWithOtp: vi.fn(async (credentials: unknown) => {
        calls.push("signInWithOtp");
        signInLinkCalls.push(credentials);
        if (options.signInLinkThrows) throw new Error("sign-in link delivery failed");
        return options.signInLinkResult ?? { data: { user: null, session: null }, error: null };
      }),
      admin: {
        createUser: vi.fn(async (attrs: unknown) => {
          calls.push("createUser");
          createAttrs.push(attrs);
          if (options.createThrows) throw new Error("create unavailable");
          return options.createResult ?? { data: { user: { id: AUTH_ID } }, error: null };
        }),
        inviteUserByEmail: vi.fn(async (email: string, opts: { redirectTo?: string }) => {
          calls.push("inviteUserByEmail");
          inviteCalls.push({ email, redirectTo: opts.redirectTo });
          if (options.inviteThrows) throw new Error("invite delivery failed");
          return options.inviteResult ?? { data: { user: { id: AUTH_ID } }, error: null };
        }),
        deleteUser: vi.fn(async (id: string, soft: boolean) => {
          calls.push("deleteUser");
          deleteCalls.push({ id, soft });
          return options.deleteResult ?? { data: { user: null }, error: null };
        }),
      },
    },
  };
  return admin;
}

function install(row: Record<string, unknown> | null, options: AdminOptions = {}, queryError: { message: string } | null = null) {
  const filters: Array<{ column: string; value: string }> = [];
  const admin = adminClient(options);
  mocks.createClient.mockReturnValue(userClient(row, filters, queryError));
  mocks.createAdminClient.mockReturnValue(admin);
  return { filters, admin };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  process.env.NEXT_PUBLIC_APP_URL = "https://atlas.example";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  mocks.requirePermission.mockResolvedValue({ organization: { id: ORG } });
});

describe("inviteEmployeeAction", () => {
  it("requires users.manage before reading employees or contacting Auth", async () => {
    mocks.requirePermission.mockImplementation(() => {
      throw new Error("unauthorized");
    });
    await expect(inviteEmployeeAction({ employeeId: EMPLOYEE_ID })).rejects.toThrow("unauthorized");
    expect(mocks.requirePermission).toHaveBeenCalledWith(PERMISSIONS.USERS_MANAGE);
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("does not invite an employee outside the caller organization", async () => {
    const { admin } = install(null);
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result).toEqual({ success: false, message: "Employee not found in your organization." });
    expect(admin.calls).toEqual([]);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("keeps the organization filter on the employee read", async () => {
    const { filters, admin } = install(null);
    await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(filters).toEqual([
      { column: "id", value: EMPLOYEE_ID },
      { column: "organization_id", value: ORG },
    ]);
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("rejects a row whose organization does not match the session", async () => {
    const { admin } = install(employeeRow({ organization_id: OTHER_ORG }));
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result.success).toBe(false);
    expect(admin.calls).toEqual([]);
  });

  it("provisions a new Auth user before any invitation email is sent", async () => {
    const { admin } = install(employeeRow());
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });

    expect(result).toEqual({ success: true, message: "Employee invitation sent." });
    expect(admin.calls).toEqual([
      "lookup_auth_user_by_email",
      "createUser",
      "provision_employee_invitation",
      "inviteUserByEmail",
    ]);
    expect(admin.createAttrs).toEqual([{ email: EMAIL, email_confirm: false }]);
    expect(admin.provisionArgs).toEqual([{
      p_organization_id: ORG,
      p_employee_id: EMPLOYEE_ID,
      p_auth_user_id: AUTH_ID,
    }]);
    expect(admin.inviteCalls).toEqual([{ email: EMAIL, redirectTo: REDIRECT }]);
    expect(admin.deleteCalls).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("action_link");
    expect(JSON.stringify(result)).not.toContain("test-service-role-key");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard/employees");
  });

  it("deletes an Auth user created in this request when provisioning fails and does not send mail", async () => {
    const { admin } = install(employeeRow(), {
      provisionError: { code: "23514", message: "employee cannot be invited" },
    });
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });

    expect(result).toEqual({
      success: false,
      message: "Account setup could not be completed. The invitation was not sent.",
    });
    expect(admin.calls).toEqual([
      "lookup_auth_user_by_email",
      "createUser",
      "provision_employee_invitation",
      "deleteUser",
    ]);
    expect(admin.deleteCalls).toEqual([{ id: AUTH_ID, soft: false }]);
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("reports reconciliation when compensation cannot delete the new Auth user", async () => {
    const { admin } = install(employeeRow(), {
      provisionError: { code: "23514", message: "employee cannot be invited" },
      deleteResult: { data: { user: null }, error: { message: "delete failed" } },
    });
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result.success).toBe(false);
    expect(result.message).toContain("not sent");
    expect(result.message).toContain("reused");
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("does not provision or delete when Auth user creation fails", async () => {
    const { admin } = install(employeeRow(), {
      createResult: { data: { user: null }, error: { code: "unexpected_failure", status: 500, message: "unavailable" } },
    });
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result).toEqual({ success: false, message: "Invitation could not be sent." });
    expect(admin.calls).toEqual(["lookup_auth_user_by_email", "createUser"]);
  });

  it("reuses an unlinked unconfirmed Auth user instead of creating a second account", async () => {
    const { admin } = install(employeeRow(), {
      lookup: [{ id: AUTH_ID, email: "Person@Example.com", email_confirmed_at: null }],
    });
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result.success).toBe(true);
    expect(admin.auth.admin.createUser).not.toHaveBeenCalled();
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(admin.provisionArgs).toEqual([{
      p_organization_id: ORG,
      p_employee_id: EMPLOYEE_ID,
      p_auth_user_id: AUTH_ID,
    }]);
    expect(admin.calls.indexOf("provision_employee_invitation")).toBeLessThan(admin.calls.indexOf("inviteUserByEmail"));
  });

  it("leaves a pre-existing orphan in place when provisioning it fails", async () => {
    const { admin } = install(employeeRow(), {
      lookup: [{ id: AUTH_ID, email: EMAIL, email_confirmed_at: null }],
      provisionError: { code: "23514", message: "employee cannot be invited" },
    });
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result.message).toContain("not sent");
    expect(admin.auth.admin.createUser).not.toHaveBeenCalled();
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("refuses an Auth account linked to another organization", async () => {
    const { admin } = install(employeeRow(), {
      lookup: [{ id: AUTH_ID, email: EMAIL, email_confirmed_at: null }],
      profiles: {
        [AUTH_ID]: { id: AUTH_ID, organization_id: OTHER_ORG, status: "invited" },
      },
    });
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result).toEqual({
      success: false,
      message: "Invitation could not be sent. The address may already have an account.",
    });
    expect(admin.auth.admin.createUser).not.toHaveBeenCalled();
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
    expect(admin.provisionArgs).toEqual([]);
  });

  it("resends a provisioned invitation without creating another Auth user", async () => {
    const { admin } = install(employeeRow({ user_id: AUTH_ID, employment_status: "invited" }), {
      lookup: [{ id: AUTH_ID, email: EMAIL, email_confirmed_at: null }],
      profiles: {
        [AUTH_ID]: { id: AUTH_ID, organization_id: ORG, status: "invited" },
      },
      links: { [AUTH_ID]: { id: EMPLOYEE_ID } },
    });
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result.success).toBe(true);
    expect(admin.calls).toEqual(["lookup_auth_user_by_email", "inviteUserByEmail"]);
    expect(admin.provisionArgs).toEqual([]);
    expect(admin.deleteCalls).toEqual([]);
    expect(admin.auth.signInWithOtp).not.toHaveBeenCalled();
  });

  describe("when the employee opened a link but never set a password", () => {
    const CONFIRMED = { id: AUTH_ID, email: EMAIL, email_confirmed_at: "2026-01-01T00:00:00Z" };
    const linkedRow = () => employeeRow({ user_id: AUTH_ID, employment_status: "invited" });
    const invitedProfile = { [AUTH_ID]: { id: AUTH_ID, organization_id: ORG, status: "invited" } };
    const link = { [AUTH_ID]: { id: EMPLOYEE_ID } };

    it("sends a fresh sign-in link instead of refusing", async () => {
      const { admin } = install(linkedRow(), { lookup: [CONFIRMED], profiles: invitedProfile, links: link });
      const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });

      expect(result).toEqual({ success: true, message: "Employee invitation sent." });
      expect(admin.calls).toEqual(["lookup_auth_user_by_email", "signInWithOtp"]);
      expect(admin.signInLinkCalls).toEqual([{
        email: EMAIL,
        options: { shouldCreateUser: false, emailRedirectTo: REDIRECT },
      }]);
      expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
      expect(admin.auth.admin.createUser).not.toHaveBeenCalled();
      expect(admin.provisionArgs).toEqual([]);
      expect(admin.deleteCalls).toEqual([]);
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard/employees");
    });

    it.each(["active", "suspended", "archived"])(
      "sends nothing once the profile is %s",
      async (status) => {
        const { admin } = install(linkedRow(), {
          lookup: [CONFIRMED],
          profiles: { [AUTH_ID]: { id: AUTH_ID, organization_id: ORG, status } },
          links: link,
        });
        const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });

        expect(result).toEqual({ success: false, message: "This employee is not eligible for an invitation." });
        expect(admin.calls).toEqual(["lookup_auth_user_by_email"]);
        expect(admin.auth.signInWithOtp).not.toHaveBeenCalled();
        expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
      }
    );

    it("sends nothing when the confirmed account belongs to another organization", async () => {
      const { admin } = install(linkedRow(), {
        lookup: [CONFIRMED],
        profiles: { [AUTH_ID]: { id: AUTH_ID, organization_id: OTHER_ORG, status: "invited" } },
        links: link,
      });
      const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });

      expect(result.success).toBe(false);
      expect(admin.auth.signInWithOtp).not.toHaveBeenCalled();
      expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
    });

    it("sends nothing to a suspended employee", async () => {
      const { admin } = install(employeeRow({ user_id: AUTH_ID, employment_status: "suspended" }), {
        lookup: [CONFIRMED],
        profiles: invitedProfile,
        links: link,
      });
      const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });

      expect(result).toEqual({ success: false, message: "This employee is not eligible for an invitation." });
      expect(admin.auth.signInWithOtp).not.toHaveBeenCalled();
    });

    it("reports a failed send and leaves the account in place", async () => {
      const { admin } = install(linkedRow(), {
        lookup: [CONFIRMED],
        profiles: invitedProfile,
        links: link,
        signInLinkResult: {
          data: { user: null, session: null },
          error: { code: "over_email_send_rate_limit", status: 429 },
        },
      });
      const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });

      expect(result.success).toBe(false);
      expect(result.message).toContain("could not be sent");
      expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
      expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
    });

    it("reports a failed send when the request throws", async () => {
      const { admin } = install(linkedRow(), {
        lookup: [CONFIRMED],
        profiles: invitedProfile,
        links: link,
        signInLinkThrows: true,
      });
      const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });

      expect(result.success).toBe(false);
      expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
    });
  });

  it("does not send a sign-in link to a confirmed account the employee is not linked to", async () => {
    const { admin } = install(employeeRow(), {
      lookup: [{ id: AUTH_ID, email: EMAIL, email_confirmed_at: "2026-01-01T00:00:00Z" }],
    });
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });

    expect(result).toEqual({
      success: false,
      message: "Invitation could not be sent. The address may already have an account.",
    });
    expect(admin.calls).toEqual(["lookup_auth_user_by_email"]);
    expect(admin.auth.signInWithOtp).not.toHaveBeenCalled();
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("does not delete a provisioned account when the invitation email fails", async () => {
    const { admin } = install(employeeRow(), {
      inviteResult: { data: { user: null }, error: { code: "over_email_send_rate_limit", status: 429 } },
    });
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result).toEqual({
      success: false,
      message: "The account was provisioned, but the invitation email could not be sent. Retry the invitation to resend it without creating another account.",
    });
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(admin.calls.indexOf("provision_employee_invitation")).toBeLessThan(admin.calls.indexOf("inviteUserByEmail"));
  });

  it("adopts an Auth user created by a concurrent request instead of deleting it", async () => {
    const { admin } = install(employeeRow(), {
      lookupQueue: [
        [],
        [{ id: AUTH_ID, email: EMAIL, email_confirmed_at: null }],
      ],
      createResult: {
        data: { user: null },
        error: { code: "email_exists", status: 422, message: "A user with this email address has already been registered" },
      },
    });
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result.success).toBe(true);
    expect(admin.auth.admin.createUser).toHaveBeenCalledTimes(1);
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(admin.provisionArgs).toEqual([{
      p_organization_id: ORG,
      p_employee_id: EMPLOYEE_ID,
      p_auth_user_id: AUTH_ID,
    }]);
  });

  it("deletes the Auth user created in this request when provisioning throws", async () => {
    const { admin } = install(employeeRow(), { provisionThrows: true });
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result.message).toContain("not sent");
    expect(admin.deleteCalls).toEqual([{ id: AUTH_ID, soft: false }]);
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("does not delete the Auth user when delivery throws after provisioning commits", async () => {
    const { admin } = install(employeeRow(), { inviteThrows: true });
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result).toEqual({
      success: false,
      message: "The account was provisioned, but the invitation email could not be sent. Retry the invitation to resend it without creating another account.",
    });
    expect(admin.calls).toContain("provision_employee_invitation");
    expect(admin.calls).toContain("inviteUserByEmail");
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it("does not delete the Auth user when a step after successful delivery throws", async () => {
    mocks.revalidatePath.mockImplementationOnce(() => {
      throw new Error("cache refresh failed");
    });
    const { admin } = install(employeeRow());
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result).toEqual({ success: true, message: "Employee invitation sent." });
    expect(admin.calls).toEqual([
      "lookup_auth_user_by_email",
      "createUser",
      "provision_employee_invitation",
      "inviteUserByEmail",
    ]);
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it("does not contact Auth for an ineligible employee", async () => {
    const { admin } = install(employeeRow({ employment_status: "suspended" }));
    const result = await inviteEmployeeAction({ employeeId: EMPLOYEE_ID });
    expect(result).toEqual({ success: false, message: "This employee is not eligible for an invitation." });
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(admin.calls).toEqual([]);
  });
});
