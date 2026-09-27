import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { PERMISSIONS } from "@/types/permissions.types";
import { hasPermission } from "@/lib/permissions/rbac";
import { EmployeeTable, EmployeeWithRelations } from "@/features/employees/components/EmployeeTable";
import { Department, Employee } from "@/types/database.types";

export default async function EmployeesPage() {
  const session = await requireAuth();
  const { organization } = session;

  if (!hasPermission(session.permissions, PERMISSIONS.EMPLOYEES_VIEW)) {
    redirect("/dashboard?error=unauthorized");
  }

  if (!organization) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Employee Directory
          </h1>
          <p className="text-sm text-muted-foreground">
            No active organization workspace found.
          </p>
        </div>
      </div>
    );
  }

  const canCreate = hasPermission(session.permissions, PERMISSIONS.EMPLOYEES_CREATE);
  const canEdit = hasPermission(session.permissions, PERMISSIONS.EMPLOYEES_UPDATE);

  const supabase = createClient();

  // Fetch employees for this organization
  const { data: rawEmployees } = await supabase
    .from("employees")
    .select("*")
    .eq("organization_id", organization.id)
    .order("created_at", { ascending: false });

  const employees = (rawEmployees as Employee[]) || [];

  // Fetch departments for this organization
  const { data: rawDepartments } = await supabase
    .from("departments")
    .select("*")
    .eq("organization_id", organization.id)
    .order("name", { ascending: true });

  const departments = (rawDepartments as Department[]) || [];

  // Map relations (department and manager)
  const employeesWithRelations: EmployeeWithRelations[] = employees.map((emp) => {
    const dept = emp.department_id
      ? departments.find((d) => d.id === emp.department_id) || null
      : null;

    const mgr = emp.manager_id
      ? employees.find((m) => m.id === emp.manager_id)
      : null;

    return {
      ...emp,
      department: dept,
      manager: mgr
        ? {
            id: mgr.id,
            first_name: mgr.first_name,
            last_name: mgr.last_name,
            email: mgr.email,
          }
        : null,
    };
  });

  return (
    <EmployeeTable
      employees={employeesWithRelations}
      departments={departments}
      canCreate={canCreate}
      canEdit={canEdit}
    />
  );
}
