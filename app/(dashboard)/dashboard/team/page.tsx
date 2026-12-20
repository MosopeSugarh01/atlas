import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { applyOwnEmployeeScope } from "@/features/employees/self-service";
import {
  applyDirectReportScope,
  canAccessMyTeam,
  DirectReportSource,
  teamAccountState,
  teamListState,
  toDirectReportDisplay,
} from "@/features/employees/team";
import { DirectReportsTable } from "@/features/employees/components/DirectReportsTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { Users2 } from "lucide-react";

export default async function TeamPage() {
  const session = await requireAuth();

  if (!canAccessMyTeam(session.role)) {
    redirect("/dashboard?error=unauthorized");
  }

  const { organization } = session;

  if (!organization) {
    return (
      <TeamShell>
        <EmptyState
          icon={Users2}
          title="No organization linked"
          description="No active organization is associated with your account, so your team cannot be shown."
        />
      </TeamShell>
    );
  }

  const supabase = createClient();
  const { data: managerRow, error: managerError } = await applyOwnEmployeeScope(
    supabase.from("employees").select("id"),
    session.id,
    organization.id
  ).maybeSingle();

  if (managerError) {
    console.error("[TeamPage manager load]:", managerError);
    return (
      <TeamShell>
        <EmptyState
          icon={Users2}
          title="Team unavailable"
          description="We couldn't load your team. Please try again."
        />
      </TeamShell>
    );
  }

  const manager = managerRow as { id: string } | null;

  if (teamAccountState(manager) === "unlinked") {
    return (
      <TeamShell>
        <EmptyState
          icon={Users2}
          title="No employee profile linked"
          description="Your account is not linked to an employee record, so direct reports cannot be shown. Nothing is created automatically."
        />
      </TeamShell>
    );
  }

  const managerEmployeeId = (manager as { id: string }).id;

  const { data: reportRows, error: reportError } = await applyDirectReportScope(
    supabase
      .from("employees")
      .select(
        "first_name, last_name, employee_number, email, job_title, department_id, employment_type, employment_status, start_date"
      ),
    managerEmployeeId,
    organization.id
  ).order("last_name", { ascending: true });

  if (reportError) {
    console.error("[TeamPage reports load]:", reportError);
    return (
      <TeamShell>
        <EmptyState
          icon={Users2}
          title="Team unavailable"
          description="We couldn't load your direct reports. Please try again."
        />
      </TeamShell>
    );
  }

  const reports = (reportRows ?? []) as DirectReportSource[];

  if (teamListState(reports.length) === "empty") {
    return (
      <TeamShell>
        <EmptyState
          icon={Users2}
          title="No direct reports"
          description="You don't currently have any direct reports."
        />
      </TeamShell>
    );
  }

  const { data: departmentRows } = await supabase
    .from("departments")
    .select("id, name")
    .eq("organization_id", organization.id);

  const departmentNames = new Map(
    ((departmentRows ?? []) as { id: string; name: string }[]).map((department) => [
      department.id,
      department.name,
    ])
  );

  const displayReports = reports.map((report) =>
    toDirectReportDisplay(
      report,
      report.department_id ? departmentNames.get(report.department_id) ?? null : null
    )
  );

  return (
    <TeamShell>
      <DirectReportsTable reports={displayReports} />
    </TeamShell>
  );
}

function TeamShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">My Team</h1>
        <p className="text-sm text-muted-foreground">
          Employees who report directly to you.
        </p>
      </div>
      {children}
    </div>
  );
}
