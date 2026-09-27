import { requireAuth } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { Employee } from "@/types/database.types";
import { EmptyState } from "@/components/shared/EmptyState";
import { SelfServiceProfileForm } from "@/features/employees/components/SelfServiceProfileForm";
import { applyOwnEmployeeScope, selfServiceView } from "@/features/employees/self-service";
import { formatFullName } from "@/lib/utils/format";
import { UserRound } from "lucide-react";

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  full_time: "Full time",
  part_time: "Part time",
  contract: "Contract",
  intern: "Intern",
};

const EMPLOYMENT_STATUS_LABELS: Record<string, string> = {
  invited: "Invited",
  onboarding: "Onboarding",
  active: "Active",
  suspended: "Suspended",
  offboarded: "Offboarded",
};

function display(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : "—";
}

export default async function ProfilePage() {
  const session = await requireAuth();
  const { organization } = session;

  if (!organization) {
    return (
      <div className="space-y-6 max-w-4xl">
        <ProfileHeader />
        <EmptyState
          icon={UserRound}
          title="No organization linked"
          description="No active organization is associated with your account, so an employee profile cannot be shown."
        />
      </div>
    );
  }

  const supabase = createClient();
  const { data: employeeRow, error: employeeError } = await applyOwnEmployeeScope(
    supabase.from("employees").select("*"),
    session.id,
    organization.id
  ).maybeSingle();

  if (employeeError) {
    console.error("[ProfilePage employee load]:", employeeError);
    return (
      <div className="space-y-6 max-w-4xl">
        <ProfileHeader />
        <EmptyState
          icon={UserRound}
          title="Profile unavailable"
          description="We couldn't load your employee profile. Please try again."
        />
      </div>
    );
  }

  const employee = (employeeRow as Employee | null) ?? null;

  if (selfServiceView(employee) === "unlinked") {
    return (
      <div className="space-y-6 max-w-4xl">
        <ProfileHeader />
        <EmptyState
          icon={UserRound}
          title="No employee profile linked"
          description="No employee profile is currently linked to your account. Your record will appear here once it has been linked. Nothing is created automatically."
        />
      </div>
    );
  }

  const linked = employee as Employee;

  let departmentName: string | null = null;
  if (linked.department_id) {
    const { data: departmentRow } = await supabase
      .from("departments")
      .select("name")
      .eq("id", linked.department_id)
      .eq("organization_id", organization.id)
      .maybeSingle();
    departmentName = (departmentRow as { name: string } | null)?.name ?? null;
  }

  // The caller's own row includes manager_id. The manager's name lives on another
  // employee row, which Stage 1 RLS only returns when this user may see that row
  // (HR/Admin org-wide, or a manager looking at a direct report). When the name
  // is not visible, the page still shows that a manager is assigned.
  let managerName: string | null = null;
  if (linked.manager_id) {
    const { data: managerRow } = await supabase
      .from("employees")
      .select("id, first_name, last_name")
      .eq("id", linked.manager_id)
      .eq("organization_id", organization.id)
      .maybeSingle();
    const manager = managerRow as { first_name: string; last_name: string } | null;
    if (manager) {
      managerName = formatFullName(manager.first_name, manager.last_name);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <ProfileHeader />
      <SelfServiceProfileForm
        phone={linked.phone}
        address={linked.address}
        emergencyContactName={linked.emergency_contact_name}
        emergencyContactPhone={linked.emergency_contact_phone}
        readOnly={{
          employeeNumber: display(linked.employee_number),
          firstName: display(linked.first_name),
          lastName: display(linked.last_name),
          email: display(linked.email),
          jobTitle: display(linked.job_title),
          department: departmentName ? departmentName : "—",
          manager: managerName ? managerName : linked.manager_id ? "Assigned" : "—",
          employmentType: EMPLOYMENT_TYPE_LABELS[linked.employment_type] || linked.employment_type,
          employmentStatus:
            EMPLOYMENT_STATUS_LABELS[linked.employment_status] || linked.employment_status,
          startDate: display(linked.start_date),
        }}
      />
    </div>
  );
}

function ProfileHeader() {
  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-foreground">My Profile</h1>
      <p className="text-sm text-muted-foreground">
        View your employee record and update your personal contact details.
      </p>
    </div>
  );
}
