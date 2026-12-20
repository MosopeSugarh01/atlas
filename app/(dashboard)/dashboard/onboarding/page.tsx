import { requireAuth } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatFullName } from "@/lib/utils/format";
import type {
  Employee,
  OnboardingAssignment,
  OnboardingAssignmentItem,
  OnboardingReminder,
  OnboardingTemplate,
  OnboardingTemplateItem,
} from "@/types/database.types";
import { recordDueOnboardingReminders } from "@/features/onboarding/actions/onboarding.actions";
import { EmployeeOnboardingChecklist } from "@/features/onboarding/components/EmployeeOnboardingChecklist";
import { InitiateOnboardingForm } from "@/features/onboarding/components/InitiateOnboardingForm";
import { OnboardingReminderBanner } from "@/features/onboarding/components/OnboardingReminderBanner";
import { OnboardingReviewPanel } from "@/features/onboarding/components/OnboardingReviewPanel";
import { OnboardingTemplateForm } from "@/features/onboarding/components/OnboardingTemplateForm";
import { ArchiveTemplateButton } from "@/features/onboarding/components/ArchiveTemplateButton";
import { outstandingOnboardingItems } from "@/features/onboarding/progress";

export default async function OnboardingPage() {
  const session = await requireAuth();
  const { organization } = session;

  if (!hasPermission(session.permissions, PERMISSIONS.ONBOARDING_VIEW)) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Onboarding</h1>
        <p className="text-sm text-muted-foreground">You do not have access to onboarding.</p>
      </div>
    );
  }

  if (!organization) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Onboarding</h1>
        <p className="text-sm text-muted-foreground">No active organization workspace found.</p>
      </div>
    );
  }

  await recordDueOnboardingReminders();

  const supabase = createClient();
  const canCreate = hasPermission(session.permissions, PERMISSIONS.ONBOARDING_CREATE);
  const canManage = hasPermission(session.permissions, PERMISSIONS.ONBOARDING_MANAGE);

  const { data: ownEmployee } = await supabase
    .from("employees")
    .select("*")
    .eq("organization_id", organization.id)
    .eq("user_id", session.id)
    .maybeSingle();

  const employee = ownEmployee as Employee | null;

  const { data: reminderRows } = employee
    ? await supabase
        .from("onboarding_reminders")
        .select("*")
        .eq("organization_id", organization.id)
        .eq("employee_id", employee.id)
        .is("acknowledged_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
    : { data: [] };

  const reminder = ((reminderRows as OnboardingReminder[] | null) ?? [])[0] ?? null;

  const { data: ownAssignments } = employee
    ? await supabase
        .from("onboarding_assignments")
        .select("*")
        .eq("organization_id", organization.id)
        .eq("employee_id", employee.id)
        .order("started_at", { ascending: false })
    : { data: [] };

  const assignments = (ownAssignments as OnboardingAssignment[] | null) ?? [];
  const currentAssignment =
    assignments.find((assignment) => assignment.status === "in_progress") ?? assignments[0] ?? null;

  const { data: ownItems } = currentAssignment
    ? await supabase
        .from("onboarding_assignment_items")
        .select("*")
        .eq("assignment_id", currentAssignment.id)
        .order("sort_order", { ascending: true })
    : { data: [] };

  const checklistItems = (ownItems as OnboardingAssignmentItem[] | null) ?? [];
  const liveOutstanding = outstandingOnboardingItems(checklistItems);

  const { data: visibleEmployees } = await supabase
    .from("employees")
    .select("*")
    .eq("organization_id", organization.id)
    .order("last_name", { ascending: true });
  const employees = (visibleEmployees as Employee[] | null) ?? [];

  const { data: orgAssignments } = await supabase
    .from("onboarding_assignments")
    .select("*")
    .eq("organization_id", organization.id)
    .order("started_at", { ascending: false });
  const visibleAssignments = (orgAssignments as OnboardingAssignment[] | null) ?? [];

  const assignmentIds = visibleAssignments.map((assignment) => assignment.id);
  const { data: orgItems } = assignmentIds.length
    ? await supabase
        .from("onboarding_assignment_items")
        .select("*")
        .in("assignment_id", assignmentIds)
        .order("sort_order", { ascending: true })
    : { data: [] };
  const visibleItems = (orgItems as OnboardingAssignmentItem[] | null) ?? [];

  const { data: templateRows } = canCreate || canManage
    ? await supabase
        .from("onboarding_templates")
        .select("*")
        .eq("organization_id", organization.id)
        .order("created_at", { ascending: false })
    : { data: [] };
  const templates = (templateRows as OnboardingTemplate[] | null) ?? [];

  const templateIds = templates.map((template) => template.id);
  const { data: templateItemRows } = templateIds.length
    ? await supabase
        .from("onboarding_template_items")
        .select("*")
        .in("template_id", templateIds)
        .order("sort_order", { ascending: true })
    : { data: [] };
  const templateItems = (templateItemRows as OnboardingTemplateItem[] | null) ?? [];

  const openEmployeeIds = new Set(
    visibleAssignments
      .filter((assignment) => assignment.status === "in_progress")
      .map((assignment) => assignment.employee_id)
  );

  const eligibleEmployees = employees
    .filter(
      (row) =>
        !openEmployeeIds.has(row.id) &&
        row.employment_status !== "suspended" &&
        row.employment_status !== "offboarded"
    )
    .map((row) => ({
      id: row.id,
      name: formatFullName(row.first_name, row.last_name),
    }));

  const employeeName = (employeeId: string) => {
    const row = employees.find((item) => item.id === employeeId);
    return row ? formatFullName(row.first_name, row.last_name) : "Employee";
  };

  const employmentStatus = (employeeId: string) =>
    employees.find((item) => item.id === employeeId)?.employment_status ?? "";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Onboarding</h1>
        <p className="text-sm text-muted-foreground">
          Checklists, assigned tasks, and document review for new hires.
        </p>
      </div>

      {reminder && liveOutstanding > 0 && (
        <OnboardingReminderBanner
          reminderId={reminder.id}
          outstandingCount={liveOutstanding}
        />
      )}

      {canManage ? (
        <Tabs defaultValue="assignments">
          <TabsList>
            <TabsTrigger value="assignments">Assignments</TabsTrigger>
            <TabsTrigger value="templates">Templates</TabsTrigger>
            <TabsTrigger value="mine">My checklist</TabsTrigger>
          </TabsList>
          <TabsContent value="assignments" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Start onboarding</CardTitle>
                <CardDescription>
                  Assign a reusable checklist to a new hire. Invited employees keep that status until they activate.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <InitiateOnboardingForm
                  employees={eligibleEmployees}
                  templates={templates
                    .filter((template) => template.status === "active")
                    .map((template) => ({ id: template.id, name: template.name }))}
                />
              </CardContent>
            </Card>
            {visibleAssignments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No onboarding assignments yet.</p>
            ) : (
              visibleAssignments.map((assignment) => (
                <OnboardingReviewPanel
                  key={assignment.id}
                  assignment={assignment}
                  employeeName={employeeName(assignment.employee_id)}
                  employmentStatus={employmentStatus(assignment.employee_id)}
                  items={visibleItems.filter((item) => item.assignment_id === assignment.id)}
                  canManage={canManage}
                />
              ))
            )}
          </TabsContent>
          <TabsContent value="templates" className="space-y-4">
            {canCreate && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">New template</CardTitle>
                  <CardDescription>Tasks and required document uploads.</CardDescription>
                </CardHeader>
                <CardContent>
                  <OnboardingTemplateForm />
                </CardContent>
              </Card>
            )}
            {templates.map((template) => (
              <Card key={template.id}>
                <CardHeader className="flex flex-row items-start justify-between">
                  <div>
                    <CardTitle className="text-base">{template.name}</CardTitle>
                    <CardDescription>{template.description || "No description"}</CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{template.status}</Badge>
                    {canCreate && template.status === "active" && (
                      <ArchiveTemplateButton templateId={template.id} />
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="space-y-1 text-sm">
                    {templateItems
                      .filter((item) => item.template_id === template.id)
                      .map((item) => (
                        <li key={item.id}>
                          {item.title} · {item.item_type}
                          {item.required ? " · required" : " · optional"}
                        </li>
                      ))}
                  </ul>
                  {canCreate && template.status === "active" && (
                    <OnboardingTemplateForm
                      template={template}
                      items={templateItems.filter((item) => item.template_id === template.id)}
                    />
                  )}
                </CardContent>
              </Card>
            ))}
          </TabsContent>
          <TabsContent value="mine">
            {currentAssignment ? (
              <EmployeeOnboardingChecklist assignment={currentAssignment} items={checklistItems} />
            ) : (
              <p className="text-sm text-muted-foreground">You have no onboarding checklist.</p>
            )}
          </TabsContent>
        </Tabs>
      ) : (
        <div className="space-y-6">
          {currentAssignment ? (
            <EmployeeOnboardingChecklist assignment={currentAssignment} items={checklistItems} />
          ) : (
            <p className="text-sm text-muted-foreground">You have no onboarding checklist.</p>
          )}

          {session.role === "manager" && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Team onboarding</h2>
              {visibleAssignments.filter((assignment) => assignment.employee_id !== employee?.id).length === 0 ? (
                <p className="text-sm text-muted-foreground">No direct reports are in onboarding.</p>
              ) : (
                visibleAssignments
                  .filter((assignment) => assignment.employee_id !== employee?.id)
                  .map((assignment) => (
                    <OnboardingReviewPanel
                      key={assignment.id}
                      assignment={assignment}
                      employeeName={employeeName(assignment.employee_id)}
                      employmentStatus={employmentStatus(assignment.employee_id)}
                      items={visibleItems.filter((item) => item.assignment_id === assignment.id)}
                      canManage={false}
                    />
                  ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
