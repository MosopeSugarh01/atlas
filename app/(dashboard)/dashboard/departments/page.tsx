import { requireAuth } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { PERMISSIONS } from "@/types/permissions.types";
import { hasPermission } from "@/lib/permissions/rbac";
import { DepartmentList, DepartmentWithStats } from "@/features/departments/components/DepartmentList";
import { Department, Employee } from "@/types/database.types";

export default async function DepartmentsPage() {
  const session = await requireAuth();
  const { organization } = session;
  const canManage = hasPermission(session.permissions, PERMISSIONS.ORGANIZATION_MANAGE);

  if (!organization) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Departments
          </h1>
          <p className="text-sm text-muted-foreground">
            No active organization workspace found.
          </p>
        </div>
      </div>
    );
  }

  const supabase = createClient();

  // Fetch departments for this organization
  const { data: rawDepts } = await supabase
    .from("departments")
    .select("*")
    .eq("organization_id", organization.id)
    .order("name", { ascending: true });

  const departments = (rawDepts as Department[]) || [];

  // Fetch all employees in organization to compute counts and populate head dropdown
  const { data: rawEmps } = await supabase
    .from("employees")
    .select("id, first_name, last_name, email, job_title, department_id, organization_id")
    .eq("organization_id", organization.id);

  const employees = (rawEmps as Employee[]) || [];

  // Map employee counts and department heads
  const departmentsWithStats: DepartmentWithStats[] = departments.map((dept) => {
    const deptEmps = employees.filter((emp) => emp.department_id === dept.id);
    const headEmp = dept.department_head_id
      ? employees.find((emp) => emp.id === dept.department_head_id)
      : null;

    return {
      ...dept,
      employee_count: deptEmps.length,
      department_head: headEmp
        ? {
            id: headEmp.id,
            first_name: headEmp.first_name,
            last_name: headEmp.last_name,
            email: headEmp.email,
          }
        : null,
    };
  });

  return (
    <DepartmentList
      departments={departmentsWithStats}
      employees={employees}
      canManage={canManage}
    />
  );
}
