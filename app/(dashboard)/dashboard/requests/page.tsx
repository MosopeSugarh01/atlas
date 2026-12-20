import { requireAuth } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatFullName } from "@/lib/utils/format";
import type {
  Employee,
  HrRequest,
  HrRequestAttachment,
  HrRequestCategory,
  HrRequestEvent,
  Profile,
} from "@/types/database.types";
import { ensureHrRequestCategories } from "@/features/requests/actions/request.actions";
import { ArchiveHrCategoryButton, HrCategoryForm } from "@/features/requests/components/HrCategoryForm";
import { HrRequestCard } from "@/features/requests/components/HrRequestCard";
import { HrRequestForm } from "@/features/requests/components/HrRequestForm";

export default async function RequestsPage() {
  const session = await requireAuth();
  const { organization } = session;

  if (!hasPermission(session.permissions, PERMISSIONS.REQUESTS_VIEW)) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">HR Requests</h1>
        <p className="text-sm text-muted-foreground">You do not have access to HR requests.</p>
      </div>
    );
  }

  if (!organization) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">HR Requests</h1>
        <p className="text-sm text-muted-foreground">No active organization workspace found.</p>
      </div>
    );
  }

  await ensureHrRequestCategories();

  const supabase = createClient();
  const canManage = hasPermission(session.permissions, PERMISSIONS.REQUESTS_MANAGE);
  const canCreate = hasPermission(session.permissions, PERMISSIONS.REQUESTS_CREATE);

  const { data: ownEmployee } = await supabase
    .from("employees")
    .select("*")
    .eq("organization_id", organization.id)
    .eq("user_id", session.id)
    .maybeSingle();
  const employee = ownEmployee as Employee | null;

  const { data: categoryRows } = await supabase
    .from("hr_request_categories")
    .select("*")
    .eq("organization_id", organization.id)
    .order("name", { ascending: true });
  const categories = (categoryRows as HrRequestCategory[] | null) ?? [];

  const { data: requestRows } = await supabase
    .from("hr_requests")
    .select("*")
    .eq("organization_id", organization.id)
    .order("created_at", { ascending: false });
  const requests = (requestRows as HrRequest[] | null) ?? [];

  const requestIds = requests.map((request) => request.id);
  const { data: attachmentRows } = requestIds.length
    ? await supabase.from("hr_request_attachments").select("*").in("request_id", requestIds)
    : { data: [] };
  const attachments = (attachmentRows as HrRequestAttachment[] | null) ?? [];

  const { data: eventRows } = requestIds.length
    ? await supabase
        .from("hr_request_events")
        .select("*")
        .in("request_id", requestIds)
        .order("created_at", { ascending: true })
    : { data: [] };
  const events = (eventRows as HrRequestEvent[] | null) ?? [];

  const { data: employeeRows } = canManage
    ? await supabase
        .from("employees")
        .select("*")
        .eq("organization_id", organization.id)
        .order("last_name", { ascending: true })
    : { data: employee ? [employee] : [] };
  const employees = (employeeRows as Employee[] | null) ?? [];

  const { data: profileRows } = canManage
    ? await supabase
        .from("profiles")
        .select("id, role, status")
        .eq("organization_id", organization.id)
        .in("role", ["hr_admin", "organization_admin"])
        .eq("status", "active")
    : { data: [] };
  const hrProfiles = (profileRows as Pick<Profile, "id" | "role" | "status">[] | null) ?? [];
  const assignees = employees
    .filter((row) => row.user_id && hrProfiles.some((profile) => profile.id === row.user_id))
    .map((row) => ({ id: row.id, name: formatFullName(row.first_name, row.last_name) }));

  const employeeName = (employeeId: string) => {
    const row = employees.find((item) => item.id === employeeId);
    return row ? formatFullName(row.first_name, row.last_name) : "Employee";
  };

  const ownRequests = employee
    ? requests.filter((request) => request.requester_id === employee.id)
    : [];

  const renderCard = (request: HrRequest, manage: boolean) => (
    <HrRequestCard
      key={request.id}
      request={request}
      category={categories.find((category) => category.id === request.category_id) ?? null}
      requesterName={manage ? employeeName(request.requester_id) : undefined}
      assigneeName={request.assigned_hr_id ? employeeName(request.assigned_hr_id) : null}
      attachments={attachments.filter((attachment) => attachment.request_id === request.id)}
      events={events.filter((event) => event.request_id === request.id)}
      assignees={assignees}
      canManage={manage}
      canAttach={canCreate && request.requester_id === employee?.id}
    />
  );

  const mine = (
    <div className="space-y-6">
      {canCreate && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Submit a request</CardTitle>
            <CardDescription>Send a service request to HR with an optional attachment.</CardDescription>
          </CardHeader>
          <CardContent>
            <HrRequestForm categories={categories} />
          </CardContent>
        </Card>
      )}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">My requests</h2>
        {ownRequests.length === 0 ? (
          <p className="text-sm text-muted-foreground">No HR requests yet.</p>
        ) : (
          ownRequests.map((request) => renderCard(request, false))
        )}
      </div>
    </div>
  );

  const queue = (
    <div className="space-y-3">
      {requests.length === 0 ? (
        <p className="text-sm text-muted-foreground">No HR requests in the queue.</p>
      ) : (
        requests.map((request) => renderCard(request, true))
      )}
    </div>
  );

  const categoryPanel = (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Categories</CardTitle>
          <CardDescription>Employees choose one of these categories when they submit a request.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <HrCategoryForm />
          {categories.map((category) => (
            <div key={category.id} className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">{category.name}</p>
                <p className="text-xs text-muted-foreground">{category.status}</p>
              </div>
              {category.status === "active" && <ArchiveHrCategoryButton category={category} />}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">HR Requests</h1>
        <p className="text-sm text-muted-foreground">
          Service requests, queue assignment, and ticket progress for {organization.name}.
        </p>
      </div>

      {canManage ? (
        <Tabs defaultValue="queue">
          <TabsList>
            <TabsTrigger value="queue">Queue</TabsTrigger>
            <TabsTrigger value="categories">Categories</TabsTrigger>
            <TabsTrigger value="mine">My requests</TabsTrigger>
          </TabsList>
          <TabsContent value="queue">{queue}</TabsContent>
          <TabsContent value="categories">{categoryPanel}</TabsContent>
          <TabsContent value="mine">{mine}</TabsContent>
        </Tabs>
      ) : (
        mine
      )}
    </div>
  );
}
