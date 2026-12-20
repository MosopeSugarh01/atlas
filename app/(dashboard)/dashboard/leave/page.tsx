import { requireAuth } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatFullName } from "@/lib/utils/format";
import type {
  Employee,
  LeaveBalance,
  LeaveHoliday,
  LeaveRequest,
  LeaveRequestEvent,
  LeaveType,
} from "@/types/database.types";
import { ensureLeaveBalances } from "@/features/leave/actions/leave.actions";
import { remainingLeaveDays } from "@/features/leave/duration";
import { ArchiveLeaveTypeButton } from "@/features/leave/components/ArchiveLeaveTypeButton";
import { DeleteHolidayButton, LeaveHolidayForm } from "@/features/leave/components/LeaveHolidayForm";
import { LeaveRequestCard } from "@/features/leave/components/LeaveRequestCard";
import { LeaveRequestForm } from "@/features/leave/components/LeaveRequestForm";
import { LeaveTypeForm } from "@/features/leave/components/LeaveTypeForm";

export default async function LeavePage() {
  const session = await requireAuth();
  const { organization } = session;

  if (!hasPermission(session.permissions, PERMISSIONS.LEAVE_VIEW)) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Leave</h1>
        <p className="text-sm text-muted-foreground">You do not have access to leave.</p>
      </div>
    );
  }

  if (!organization) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Leave</h1>
        <p className="text-sm text-muted-foreground">No active organization workspace found.</p>
      </div>
    );
  }

  await ensureLeaveBalances();

  const supabase = createClient();
  const canManage = hasPermission(session.permissions, PERMISSIONS.LEAVE_MANAGE);
  const canApprove = hasPermission(session.permissions, PERMISSIONS.LEAVE_APPROVE);
  const canCreate = hasPermission(session.permissions, PERMISSIONS.LEAVE_CREATE);
  const year = new Date().getFullYear();

  const { data: ownEmployee } = await supabase
    .from("employees")
    .select("*")
    .eq("organization_id", organization.id)
    .eq("user_id", session.id)
    .maybeSingle();
  const employee = ownEmployee as Employee | null;

  const { data: typeRows } = await supabase
    .from("leave_types")
    .select("*")
    .eq("organization_id", organization.id)
    .order("name", { ascending: true });
  const leaveTypes = (typeRows as LeaveType[] | null) ?? [];

  const { data: holidayRows } = await supabase
    .from("leave_holidays")
    .select("*")
    .eq("organization_id", organization.id)
    .order("holiday_date", { ascending: true });
  const holidays = (holidayRows as LeaveHoliday[] | null) ?? [];

  const { data: visibleEmployees } = await supabase
    .from("employees")
    .select("*")
    .eq("organization_id", organization.id)
    .order("last_name", { ascending: true });
  const employees = (visibleEmployees as Employee[] | null) ?? [];

  const { data: balanceRows } = await supabase
    .from("leave_balances")
    .select("*")
    .eq("organization_id", organization.id)
    .eq("year", year);
  const balances = (balanceRows as LeaveBalance[] | null) ?? [];

  const { data: requestRows } = await supabase
    .from("leave_requests")
    .select("*")
    .eq("organization_id", organization.id)
    .order("created_at", { ascending: false });
  const requests = (requestRows as LeaveRequest[] | null) ?? [];

  const requestIds = requests.map((request) => request.id);
  const { data: eventRows } = requestIds.length
    ? await supabase
        .from("leave_request_events")
        .select("*")
        .in("request_id", requestIds)
        .order("created_at", { ascending: true })
    : { data: [] };
  const events = (eventRows as LeaveRequestEvent[] | null) ?? [];

  const ownBalances = employee
    ? balances.filter((balance) => balance.employee_id === employee.id)
    : [];
  const ownRequests = employee
    ? requests.filter((request) => request.employee_id === employee.id)
    : [];
  const reviewRequests = requests.filter((request) => {
    if (request.employee_id === employee?.id) return false;
    if (canManage) return true;
    return canApprove && request.approver_id === employee?.id;
  });

  const employeeName = (employeeId: string) => {
    const row = employees.find((item) => item.id === employeeId);
    return row ? formatFullName(row.first_name, row.last_name) : "Employee";
  };
  const typeFor = (leaveTypeId: string) => leaveTypes.find((type) => type.id === leaveTypeId) ?? null;
  const eventsFor = (requestId: string) => events.filter((event) => event.request_id === requestId);

  const ownPanel = (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {leaveTypes
          .filter((type) => type.status === "active")
          .map((type) => {
            const balance = ownBalances.find((row) => row.leave_type_id === type.id);
            return (
              <Card key={type.id}>
                <CardHeader>
                  <CardTitle className="text-base">{type.name}</CardTitle>
                  <CardDescription>
                    {balance
                      ? `${remainingLeaveDays(balance)} remaining of ${balance.allocated}`
                      : "Balance opens when this leave type is available"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  Used {balance?.used ?? 0} · Pending {balance?.pending ?? 0}
                  {balance?.carried_over ? ` · Carried over ${balance.carried_over}` : ""}
                </CardContent>
              </Card>
            );
          })}
      </div>

      {canCreate && employee && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Request leave</CardTitle>
            <CardDescription>
              Duration excludes weekends and organization holidays. A confirmation is required before submit.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LeaveRequestForm
              leaveTypes={leaveTypes}
              balances={ownBalances}
              holidays={holidays.map((holiday) => holiday.holiday_date)}
            />
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Leave history</h2>
        {ownRequests.length === 0 ? (
          <p className="text-sm text-muted-foreground">No leave requests yet.</p>
        ) : (
          ownRequests.map((request) => (
            <LeaveRequestCard
              key={request.id}
              request={request}
              leaveType={typeFor(request.leave_type_id)}
              events={eventsFor(request.id)}
              canCancel={canCreate}
              canReview={false}
            />
          ))
        )}
      </div>
    </div>
  );

  const reviewPanel = (
    <div className="space-y-3">
      {reviewRequests.length === 0 ? (
        <p className="text-sm text-muted-foreground">No leave requests to review.</p>
      ) : (
        reviewRequests.map((request) => (
          <LeaveRequestCard
            key={request.id}
            request={request}
            leaveType={typeFor(request.leave_type_id)}
            employeeName={employeeName(request.employee_id)}
            events={eventsFor(request.id)}
            canCancel={false}
            canReview={canManage || (canApprove && request.status === "pending")}
          />
        ))
      )}
    </div>
  );

  const policyPanel = (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">New leave type</CardTitle>
          <CardDescription>Annual allocation, carry-over, and approval rules.</CardDescription>
        </CardHeader>
        <CardContent>
          <LeaveTypeForm />
        </CardContent>
      </Card>
      {leaveTypes.map((type) => (
        <Card key={type.id}>
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <CardTitle className="text-base">{type.name}</CardTitle>
              <CardDescription>
                {type.annual_days} days · {type.requires_approval ? "Needs approval" : "Auto-approved"}
                {type.carries_over ? ` · Carry over up to ${type.max_carry_over}` : " · No carry-over"}
              </CardDescription>
            </div>
            {type.status === "active" && <ArchiveLeaveTypeButton leaveTypeId={type.id} />}
          </CardHeader>
          {type.status === "active" && (
            <CardContent>
              <LeaveTypeForm leaveType={type} />
            </CardContent>
          )}
        </Card>
      ))}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Holidays</CardTitle>
          <CardDescription>These dates are excluded from leave duration.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <LeaveHolidayForm />
          {holidays.length === 0 ? (
            <p className="text-sm text-muted-foreground">No holidays configured.</p>
          ) : (
            holidays.map((holiday) => (
              <div key={holiday.id} className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">{holiday.name}</p>
                  <p className="text-xs text-muted-foreground">{holiday.holiday_date}</p>
                </div>
                <DeleteHolidayButton holiday={holiday} />
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Leave</h1>
        <p className="text-sm text-muted-foreground">
          Balances, requests, and approvals for {organization.name}.
        </p>
      </div>

      {canManage ? (
        <Tabs defaultValue="requests">
          <TabsList>
            <TabsTrigger value="requests">Requests</TabsTrigger>
            <TabsTrigger value="policy">Policy</TabsTrigger>
            <TabsTrigger value="mine">My leave</TabsTrigger>
          </TabsList>
          <TabsContent value="requests">{reviewPanel}</TabsContent>
          <TabsContent value="policy">{policyPanel}</TabsContent>
          <TabsContent value="mine">{ownPanel}</TabsContent>
        </Tabs>
      ) : canApprove ? (
        <div className="space-y-6">
          {ownPanel}
          <div className="space-y-3">
            <h2 className="text-lg font-semibold">Team requests</h2>
            {reviewPanel}
          </div>
        </div>
      ) : (
        ownPanel
      )}
    </div>
  );
}
