import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  EmployeeTable,
  EmployeeWithRelations,
} from "@/features/employees/components/EmployeeTable";
import { INVITATION_RESEND_COOLDOWN_MS } from "@/features/employees/components/InviteEmployeeButton";
import {
  invitationControl,
  invitationControlsByEmployee,
} from "@/features/employees/invitations/invitation-controls";
import { hasPermission, resolveRolePermissions } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import type { RoleType } from "@/types/database.types";

const { inviteEmployeeAction, toastSuccess, toastError } = vi.hoisted(() => ({
  inviteEmployeeAction: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/features/employees/actions/employee-invitation.actions", () => ({
  inviteEmployeeAction,
}));

vi.mock("@/features/employees/actions/employee.actions", () => ({
  createEmployeeAction: vi.fn(),
  updateEmployeeAction: vi.fn(),
}));

vi.mock("@/features/employees/actions/import.actions", () => ({
  previewEmployeeImportAction: vi.fn(),
  commitEmployeeImportAction: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: toastSuccess, error: toastError },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const ORG = "org-alpha";
const NOW = "2026-01-01T00:00:00.000Z";
const PENDING_USER = "user-pending";
const ACTIVE_USER = "user-active";

function employee(overrides: Partial<EmployeeWithRelations> = {}): EmployeeWithRelations {
  return {
    id: "emp-placeholder",
    organization_id: ORG,
    user_id: null,
    employee_number: null,
    first_name: "Placeholder",
    last_name: "Person",
    email: "placeholder@atlas.test",
    phone: null,
    address: null,
    emergency_contact_name: null,
    emergency_contact_phone: null,
    job_title: null,
    department_id: null,
    manager_id: null,
    employment_type: "full_time",
    employment_status: "active",
    start_date: null,
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
}

const UNLINKED = employee({
  id: "emp-unlinked",
  first_name: "Ada",
  last_name: "Okafor",
  email: "ada@atlas.test",
  invitationControl: "invite",
});

const PENDING = employee({
  id: "emp-pending",
  user_id: PENDING_USER,
  first_name: "Bello",
  last_name: "Ibrahim",
  email: "bello@atlas.test",
  employment_status: "invited",
  invitationControl: "resend",
});

const ACTIVATED = employee({
  id: "emp-active",
  user_id: ACTIVE_USER,
  first_name: "Chidi",
  last_name: "Eze",
  email: "chidi@atlas.test",
  invitationControl: "none",
});

const SUSPENDED = employee({
  id: "emp-suspended",
  first_name: "Dayo",
  last_name: "Lawal",
  email: "dayo@atlas.test",
  employment_status: "suspended",
  invitationControl: "none",
});

function renderDirectory(
  props: { canEdit?: boolean; canInvite?: boolean } = {},
  employees: EmployeeWithRelations[] = [UNLINKED, PENDING, ACTIVATED, SUSPENDED]
) {
  return render(
    <EmployeeTable
      employees={employees}
      departments={[]}
      canCreate={false}
      canEdit={props.canEdit ?? false}
      canInvite={props.canInvite ?? true}
    />
  );
}

function rowFor(name: string): HTMLElement {
  const row = screen.getAllByRole("row").find((candidate) => candidate.textContent?.includes(name));
  if (!row) throw new Error(`No directory row found for "${name}".`);
  return row;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  inviteEmployeeAction.mockReset();
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe("invitation control decision", () => {
  const invited = new Set([PENDING_USER]);

  it("offers an invitation for an unlinked employee with an address", () => {
    expect(
      invitationControl({ user_id: null, email: "ada@atlas.test", employment_status: "active" }, invited)
    ).toBe("invite");
    expect(
      invitationControl({ user_id: null, email: "ada@atlas.test", employment_status: "onboarding" }, invited)
    ).toBe("invite");
  });

  it("offers a resend only while the linked profile is still invited", () => {
    expect(
      invitationControl(
        { user_id: PENDING_USER, email: "bello@atlas.test", employment_status: "invited" },
        invited
      )
    ).toBe("resend");
  });

  it("offers nothing once the linked account is active", () => {
    // employment_status stays invited after activation, so it cannot be the signal.
    expect(
      invitationControl(
        { user_id: ACTIVE_USER, email: "chidi@atlas.test", employment_status: "invited" },
        invited
      )
    ).toBe("none");
  });

  it("offers nothing for a linked employee when invited profiles could not be read", () => {
    expect(
      invitationControl(
        { user_id: PENDING_USER, email: "bello@atlas.test", employment_status: "invited" },
        new Set()
      )
    ).toBe("none");
  });

  it.each(["suspended", "offboarded"])("offers nothing for a %s employee", (status) => {
    expect(
      invitationControl({ user_id: null, email: "dayo@atlas.test", employment_status: status }, invited)
    ).toBe("none");
    expect(
      invitationControl(
        { user_id: PENDING_USER, email: "dayo@atlas.test", employment_status: status },
        invited
      )
    ).toBe("none");
  });

  it.each([null, "", "   "])("offers nothing when the address is %j", (email) => {
    expect(invitationControl({ user_id: null, email, employment_status: "active" }, invited)).toBe(
      "none"
    );
  });

  it("maps every employee to its own control", () => {
    expect(invitationControlsByEmployee([UNLINKED, PENDING, ACTIVATED, SUSPENDED], invited)).toEqual({
      "emp-unlinked": "invite",
      "emp-pending": "resend",
      "emp-active": "none",
      "emp-suspended": "none",
    });
  });

  it("matches the roles that inviteEmployeeAction accepts", () => {
    const canInvite = (role: RoleType) =>
      hasPermission(resolveRolePermissions(role), PERMISSIONS.USERS_MANAGE);
    expect(canInvite("organization_admin")).toBe(true);
    expect(canInvite("hr_admin")).toBe(true);
    expect(canInvite("manager")).toBe(false);
    expect(canInvite("employee")).toBe(false);
  });
});

describe("employee directory invitation controls", () => {
  it("shows Invite, Resend, or nothing according to each employee's state", () => {
    renderDirectory();

    expect(within(rowFor("Ada")).getByRole("button", { name: "Invite Ada Okafor" })).toBeTruthy();
    expect(
      within(rowFor("Bello")).getByRole("button", { name: "Resend invitation to Bello Ibrahim" })
    ).toBeTruthy();
    expect(within(rowFor("Chidi")).queryByRole("button")).toBeNull();
    expect(within(rowFor("Dayo")).queryByRole("button")).toBeNull();
  });

  it("shows no invitation control without the invite permission", () => {
    renderDirectory({ canEdit: true, canInvite: false });

    expect(screen.queryByRole("button", { name: /Invite|Resend/ })).toBeNull();
    expect(within(rowFor("Ada")).getByRole("button", { name: "Edit" })).toBeTruthy();
  });

  it("shows no invitation control when the server did not decide one", () => {
    renderDirectory({}, [employee({ id: "emp-bare", first_name: "Emeka", last_name: "Obi" })]);

    expect(within(rowFor("Emeka")).queryByRole("button")).toBeNull();
  });

  it("keeps the action column for a user who can invite but not edit", () => {
    renderDirectory({ canEdit: false, canInvite: true });

    expect(screen.getByRole("columnheader", { name: "Action" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("does not send anything until the invitation is confirmed", async () => {
    renderDirectory();

    fireEvent.click(screen.getByRole("button", { name: "Invite Ada Okafor" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Send invitation?")).toBeTruthy();
    expect(dialog.textContent).toContain("Ada Okafor");
    expect(dialog.textContent).toContain("ada@atlas.test");
    expect(inviteEmployeeAction).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(inviteEmployeeAction).not.toHaveBeenCalled();
  });

  it("sends only the employee id and reports success", async () => {
    inviteEmployeeAction.mockResolvedValue({ success: true, message: "Employee invitation sent." });
    renderDirectory();

    fireEvent.click(screen.getByRole("button", { name: "Invite Ada Okafor" }));
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(inviteEmployeeAction).toHaveBeenCalledTimes(1);
    expect(inviteEmployeeAction).toHaveBeenCalledWith({ employeeId: "emp-unlinked" });
    expect(toastSuccess).toHaveBeenCalledWith("Employee invitation sent.");
  });

  it("resends through the same action for an employee awaiting activation", async () => {
    inviteEmployeeAction.mockResolvedValue({ success: true, message: "Employee invitation sent." });
    renderDirectory();

    fireEvent.click(screen.getByRole("button", { name: "Resend invitation to Bello Ibrahim" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Resend invitation?")).toBeTruthy();
    expect(dialog.textContent).toContain("bello@atlas.test");
    fireEvent.click(within(dialog).getByRole("button", { name: "Resend invitation" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(inviteEmployeeAction).toHaveBeenCalledWith({ employeeId: "emp-pending" });
  });

  it("shows the server's message and allows a retry when the send fails", async () => {
    inviteEmployeeAction
      .mockResolvedValueOnce({
        success: false,
        message: "This employee is not eligible for an invitation.",
      })
      .mockResolvedValueOnce({ success: true, message: "Employee invitation sent." });
    renderDirectory();

    fireEvent.click(screen.getByRole("button", { name: "Invite Ada Okafor" }));
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("This employee is not eligible for an invitation.");
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(toastSuccess).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(inviteEmployeeAction).toHaveBeenCalledTimes(2);
    expect(toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("shows a general message when the request itself fails", async () => {
    inviteEmployeeAction.mockRejectedValue(new Error("fetch failed: internal detail"));
    renderDirectory();

    fireEvent.click(screen.getByRole("button", { name: "Invite Ada Okafor" }));
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("The invitation could not be sent. Please try again.");
    expect(alert.textContent).not.toContain("internal detail");
  });

  it("sends once when the confirm button is clicked repeatedly", async () => {
    const pending = deferred<{ success: boolean; message: string }>();
    inviteEmployeeAction.mockReturnValue(pending.promise);
    renderDirectory();

    fireEvent.click(screen.getByRole("button", { name: "Invite Ada Okafor" }));
    const confirm = screen.getByRole("button", { name: "Send invitation" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() => expect((confirm as HTMLButtonElement).disabled).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(inviteEmployeeAction).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve({ success: true, message: "Employee invitation sent." });
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(inviteEmployeeAction).toHaveBeenCalledTimes(1);
  });
});

describe("resend cooldown", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("disables the control after a send and enables it again after the cooldown", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    inviteEmployeeAction.mockResolvedValue({ success: true, message: "Employee invitation sent." });
    renderDirectory();

    fireEvent.click(screen.getByRole("button", { name: "Resend invitation to Bello Ibrahim" }));
    fireEvent.click(screen.getByRole("button", { name: "Resend invitation" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const sent = screen.getByRole("button", { name: "Invitation sent to Bello Ibrahim" });
    expect((sent as HTMLButtonElement).disabled).toBe(true);
    expect(sent.textContent).toContain("Sent");
    // Another employee's control is unaffected.
    expect(
      (screen.getByRole("button", { name: "Invite Ada Okafor" }) as HTMLButtonElement).disabled
    ).toBe(false);

    // The fake clock also follows real time so waitFor can poll, which is why
    // the two steps leave a margin instead of landing on the exact boundary.
    const margin = 5_000;
    act(() => {
      vi.advanceTimersByTime(INVITATION_RESEND_COOLDOWN_MS - margin);
    });
    expect(screen.getByRole("button", { name: "Invitation sent to Bello Ibrahim" })).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(margin);
    });
    const resend = screen.getByRole("button", { name: "Resend invitation to Bello Ibrahim" });
    expect((resend as HTMLButtonElement).disabled).toBe(false);
  });

  it("does not start a cooldown when the send fails", async () => {
    inviteEmployeeAction.mockResolvedValue({ success: false, message: "Invitation could not be sent." });
    renderDirectory();

    fireEvent.click(screen.getByRole("button", { name: "Resend invitation to Bello Ibrahim" }));
    fireEvent.click(screen.getByRole("button", { name: "Resend invitation" }));
    await screen.findByRole("alert");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const resend = screen.getByRole("button", { name: "Resend invitation to Bello Ibrahim" });
    expect((resend as HTMLButtonElement).disabled).toBe(false);
  });
});
