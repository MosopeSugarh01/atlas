import { requireAuth } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils/cn";
import { formatFullName, formatRoleLabel } from "@/lib/utils/format";
import { StatCard } from "@/components/shared/StatCard";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Users,
  Building2,
  CalendarDays,
  LifeBuoy,
  UserCheck,
  Sparkles,
  ArrowRight,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Megaphone,
} from "lucide-react";
import Link from "next/link";
import { countOpenOnboarding, loadOwnOnboardingSummary } from "@/features/onboarding/dashboard";
import {
  countEmployeesOnLeave,
  loadOwnLeaveSummary,
  loadPendingLeaveApprovals,
} from "@/features/leave/dashboard";
import { countOpenHrRequests, loadOpenHrRequests } from "@/features/requests/dashboard";
import { hrRequestStatusLabel } from "@/features/requests/status";
import { loadDashboardAnnouncements } from "@/features/announcements/dashboard";
import { announcementAudienceLabel, formatAnnouncementWhen } from "@/features/announcements/access";
import type { Announcement, Employee, HrRequest, LeaveRequest, OnboardingAssignment } from "@/types/database.types";

export default async function DashboardPage() {
  const session = await requireAuth();
  const { profile, role, organization } = session;
  const firstName = profile?.first_name || "there";
  const fullName = formatFullName(profile?.first_name, profile?.last_name);

  // 1. Employee Dashboard Foundation (Section 16)
  if (role === "employee") {
    const onboarding = organization
      ? await loadOwnOnboardingSummary(organization.id, session.id)
      : { assignment: null, outstanding: 0, nextItem: null };
    const leave = organization
      ? await loadOwnLeaveSummary(organization.id, session.id)
      : { remaining: 0, pending: 0, typeName: "Leave" };
    const supabase = createClient();
    const { data: ownEmployee } = organization
      ? await supabase
          .from("employees")
          .select("id")
          .eq("organization_id", organization.id)
          .eq("user_id", session.id)
          .maybeSingle()
      : { data: null };
    const openHrRequests = organization
      ? await countOpenHrRequests(organization.id, (ownEmployee as { id: string } | null)?.id ?? null)
      : 0;
    const announcements = organization ? await loadDashboardAnnouncements() : [];
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Good morning, {firstName}
          </h1>
          <p className="text-sm text-muted-foreground">
            Welcome to your Atlas employee self-service hub at {organization?.name}.
          </p>
        </div>

        {/* Top Summary Stats */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            title="Leave Balance"
            value={`${leave.remaining} Days`}
            description={`${leave.typeName} remaining for this year`}
            icon={CalendarDays}
          />
          <StatCard
            title="Pending Requests"
            value={String(openHrRequests)}
            description="Open HR service requests"
            icon={LifeBuoy}
          />
          <StatCard
            title="Account Status"
            value="Active"
            description={`Profile verified for ${organization?.name}`}
            icon={CheckCircle2}
          />
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* My Tasks */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center justify-between">
                <span>My Tasks</span>
                <Badge variant="outline">
                  {onboarding.outstanding > 0 ? `${onboarding.outstanding} Remaining` : "1 Remaining"}
                </Badge>
              </CardTitle>
              <CardDescription>Action items requiring your attention</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-start space-x-3 rounded-lg border p-3 bg-muted/20">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-foreground">Complete profile</p>
                  <p className="text-xs text-muted-foreground">Add emergency contact & address</p>
                </div>
                <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                  <Link href="/dashboard/profile">Edit</Link>
                </Button>
              </div>

              {onboarding.nextItem ? (
                <div className="flex items-start space-x-3 rounded-lg border p-3 bg-muted/20">
                  <Clock className="h-4 w-4 text-amber-600 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-foreground">{onboarding.nextItem.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {onboarding.assignment?.progress_percent ?? 0}% of onboarding complete
                    </p>
                  </div>
                  <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                    <Link href="/dashboard/onboarding">View</Link>
                  </Button>
                </div>
              ) : (
                <div className="flex items-start space-x-3 rounded-lg border p-3 bg-muted/20">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-foreground">Onboarding checklist</p>
                    <p className="text-xs text-muted-foreground">No outstanding onboarding items</p>
                  </div>
                  <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                    <Link href="/dashboard/onboarding">View</Link>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Announcements */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center space-x-2">
                <Megaphone className="h-4 w-4 text-primary" />
                <span>Announcements</span>
              </CardTitle>
              <CardDescription>Latest company updates and broadcasts</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {announcements.length === 0 ? (
                <p className="text-sm text-muted-foreground">No announcements for you yet.</p>
              ) : (
                announcements.map((announcement: Announcement) => (
                  <div key={announcement.id} className="rounded-lg border bg-muted/20 p-4">
                    <div className="flex items-center justify-between">
                      <Badge variant={announcement.priority === "critical" ? "destructive" : "info"} className="text-[10px]">
                        {announcementAudienceLabel(announcement.audience_type, null, announcement.allowed_roles)}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground">
                        {formatAnnouncementWhen(announcement.published_at)}
                      </span>
                    </div>
                    <h4 className="mt-2 text-sm font-semibold text-foreground">{announcement.title}</h4>
                    <p className="mt-1 text-xs text-muted-foreground">{announcement.body}</p>
                  </div>
                ))
              )}
              <Button asChild variant="ghost" size="sm" className="h-7 px-0 text-xs">
                <Link href="/dashboard/announcements">View all announcements</Link>
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Ask Atlas Quick Bar */}
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center space-x-3">
              <div className="rounded-xl bg-primary p-2.5 text-primary-foreground">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground">Ask Atlas HR Assistant</h3>
                <p className="text-xs text-muted-foreground">
                  &quot;What can I help you with today? Ask about leave policy, company benefits, or submit requests.&quot;
                </p>
              </div>
            </div>
            <Button asChild size="sm">
              <Link href="/dashboard/assistant">
                Start Chat
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // 2. Manager Dashboard Foundation (Section 16)
  if (role === "manager") {
    const openOnboarding = organization ? await countOpenOnboarding(organization.id) : 0;
    const supabase = createClient();
    const { data: managerEmployee } = organization
      ? await supabase
          .from("employees")
          .select("id")
          .eq("organization_id", organization.id)
          .eq("user_id", session.id)
          .maybeSingle()
      : { data: null };
    const managerEmployeeId = (managerEmployee as { id: string } | null)?.id ?? null;
    const pendingLeave =
      organization && managerEmployeeId
        ? await loadPendingLeaveApprovals(organization.id, managerEmployeeId)
        : [];
    const pendingPeople = await loadLeaveEmployeeNames(
      organization?.id,
      pendingLeave.map((request) => request.employee_id)
    );
    const team = organization && managerEmployeeId
      ? await loadDirectReports(organization.id, managerEmployeeId)
      : [];
    const teamOnLeave = organization
      ? await countTeamMembersOnLeave(organization.id, team.map((member) => member.id))
      : 0;
    const availability = team.length === 0 ? 100 : Math.round(((team.length - teamOnLeave) / team.length) * 100);
    const announcements = organization ? await loadDashboardAnnouncements() : [];
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Good morning, {firstName}
          </h1>
          <p className="text-sm text-muted-foreground">
            Team & Department Management Overview • {organization?.name}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Team Size"
            value={`${team.length} Member${team.length === 1 ? "" : "s"}`}
            description="Direct reports in your team"
            icon={Users}
          />
          <StatCard
            title="Pending Approvals"
            value={`${pendingLeave.length} Request${pendingLeave.length === 1 ? "" : "s"}`}
            description="Leave requests awaiting your review"
            icon={Clock}
          />
          <StatCard
            title="Team Availability"
            value={`${availability}%`}
            description={teamOnLeave > 0 ? `${teamOnLeave} on leave today` : "All team members available today"}
            icon={CheckCircle2}
          />
          <StatCard
            title="Onboarding Hires"
            value={`${openOnboarding} In Progress`}
            description="Direct reports completing onboarding"
            icon={UserCheck}
          />
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Pending Approvals */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pending Approvals</CardTitle>
              <CardDescription>Leave and service requests requiring manager sign-off</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {pendingLeave.length === 0 ? (
                <p className="text-xs text-muted-foreground">No leave requests are waiting for review.</p>
              ) : (
                pendingLeave.map((request) => (
                  <div key={request.id} className="flex items-center justify-between rounded-lg border p-3 bg-muted/20">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {pendingPeople.get(request.employee_id) ?? "Employee"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {request.duration_days} day{request.duration_days === 1 ? "" : "s"} · {request.start_date}
                      </p>
                    </div>
                    <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                      <Link href="/dashboard/leave">Review</Link>
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* My Team */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">My Team</CardTitle>
              <CardDescription>Direct reports overview and status</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {team.length === 0 ? (
                <p className="text-xs text-muted-foreground">No direct reports yet.</p>
              ) : (
                team.map((member, index) => (
                  <div
                    key={member.id}
                    className={cn(
                      "flex items-center justify-between text-xs py-1.5",
                      index < team.length - 1 && "border-b"
                    )}
                  >
                    <span className="font-medium text-foreground">
                      {formatFullName(member.first_name, member.last_name)}
                    </span>
                    <Badge variant={member.employment_status === "onboarding" ? "info" : "success"}>
                      {member.employment_status}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center space-x-2">
              <Megaphone className="h-4 w-4 text-primary" />
              <span>Announcements</span>
            </CardTitle>
            <CardDescription>Latest company updates and broadcasts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {announcements.length === 0 ? (
              <p className="text-sm text-muted-foreground">No announcements for you yet.</p>
            ) : (
              announcements.slice(0, 3).map((announcement: Announcement) => (
                <div key={announcement.id} className="rounded-lg border bg-muted/20 p-4">
                  <h4 className="text-sm font-semibold text-foreground">{announcement.title}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">{announcement.body}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // 3. HR Admin Dashboard Foundation (Section 16)
  if (role === "hr_admin") {
    const openOnboarding = organization ? await countOpenOnboarding(organization.id) : 0;
    const pipeline = organization ? await loadOnboardingPipeline(organization.id) : [];
    const onLeave = organization ? await countEmployeesOnLeave(organization.id) : 0;
    const pendingLeave = organization ? await loadPendingLeaveApprovals(organization.id) : [];
    const openHrRequests = organization ? await countOpenHrRequests(organization.id) : 0;
    const hrQueue = organization ? await loadOpenHrRequests(organization.id) : [];
    const hrPeople = await loadLeaveEmployeeNames(
      organization?.id,
      hrQueue.map((request) => request.requester_id)
    );
    const employeeCount = organization ? await countOrganizationEmployees(organization.id) : 0;
    const announcements = organization ? await loadDashboardAnnouncements() : [];
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Good morning, {firstName}
          </h1>
          <p className="text-sm text-muted-foreground">
            HR Operations & Workforce Administration • {organization?.name}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Total Employees"
            value={String(employeeCount)}
            description="Workforce headcount"
            icon={Users}
          />
          <StatCard
            title="Pending Requests"
            value={String(openHrRequests)}
            description="Open tickets in HR queue"
            icon={LifeBuoy}
          />
          <StatCard
            title="Currently On Leave"
            value={String(onLeave)}
            description="Employees on approved leave"
            icon={CalendarDays}
          />
          <StatCard
            title="Active Onboarding"
            value={String(openOnboarding)}
            description="New hires in onboarding flow"
            icon={UserCheck}
          />
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* HR Requests */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center justify-between">
                <span>HR Request Queue</span>
                <Badge variant="outline">{openHrRequests} Open</Badge>
              </CardTitle>
              <CardDescription>Service inquiries and document requests from staff</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {hrQueue.length === 0 ? (
                <p className="text-xs text-muted-foreground">No open HR requests.</p>
              ) : (
                hrQueue.map((request: HrRequest) => (
                  <div key={request.id} className="flex items-center justify-between rounded-lg border p-3 bg-muted/20">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{request.subject}</p>
                      <p className="text-xs text-muted-foreground">
                        Requester: {hrPeople.get(request.requester_id) ?? "Employee"}
                      </p>
                    </div>
                    <Badge variant={request.status === "pending" ? "warning" : "info"}>
                      {hrRequestStatusLabel(request.status)}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Onboarding Overview */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Onboarding Pipelines</CardTitle>
              <CardDescription>New employee checklist progress</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {pipeline.length === 0 ? (
                <p className="text-xs text-muted-foreground">No onboarding is in progress.</p>
              ) : (
                pipeline.map((row) => (
                  <div key={row.id} className="rounded-lg border p-3 bg-muted/20 space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-foreground">{row.name}</span>
                      <span className="text-muted-foreground">{row.progress}% Complete</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      <div className="h-full bg-primary rounded-full" style={{ width: `${row.progress}%` }} />
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center space-x-2">
              <Megaphone className="h-4 w-4 text-primary" />
              <span>Announcements</span>
            </CardTitle>
            <CardDescription>Latest company updates and broadcasts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {announcements.length === 0 ? (
              <p className="text-sm text-muted-foreground">No announcements yet.</p>
            ) : (
              announcements.slice(0, 3).map((announcement: Announcement) => (
                <div key={announcement.id} className="rounded-lg border bg-muted/20 p-4">
                  <h4 className="text-sm font-semibold text-foreground">{announcement.title}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">{announcement.body}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // 4. Organization Admin Dashboard Foundation (Section 16)
  const overview = organization
    ? await loadOrganizationOverview(organization.id)
    : null;
  const openOnboarding = organization ? await countOpenOnboarding(organization.id) : 0;
  const onLeave = organization ? await countEmployeesOnLeave(organization.id) : 0;
  const pendingLeave = organization ? await loadPendingLeaveApprovals(organization.id) : [];
  const openHrRequests = organization ? await countOpenHrRequests(organization.id) : 0;
  const announcements = organization ? await loadDashboardAnnouncements() : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Organization Overview
          </h1>
          <p className="text-sm text-muted-foreground">
            Executive Summary & System Governance for {organization?.name || "Atlas Organization"}
          </p>
        </div>
        <Badge variant="outline" className="w-fit">
          Tenant ID: {organization?.id.substring(0, 8)}...
        </Badge>
      </div>

      {/* Overview Stat Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          title="Total Employees"
          value={overview ? overview.employeeCount : "Unavailable"}
          description={
            overview
              ? "Enrolled in organization"
              : "Employee records could not be loaded"
          }
          icon={Users}
        />
        <StatCard
          title="Departments"
          value={overview ? overview.activeDepartmentCount : "Unavailable"}
          description={
            overview
              ? "Active organizational units"
              : "Department records could not be loaded"
          }
          icon={Building2}
        />
        <StatCard
          title="Active Users"
          value={overview ? overview.activeUserCount : "Unavailable"}
          description={
            overview
              ? "Active profile credentials"
              : "Profile records could not be loaded"
          }
          icon={CheckCircle2}
        />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Workforce Overview */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Workforce Overview</CardTitle>
            <CardDescription>Departmental distribution & system status</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {!overview ? (
              <p className="text-xs text-muted-foreground">
                Workforce distribution could not be loaded. Please refresh to try again.
              </p>
            ) : overview.departments.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No departments yet. Create a department to see how your workforce is
                distributed.
              </p>
            ) : (
              overview.departments.map((department, index) => (
                <div
                  key={department.id}
                  className={cn(
                    "flex justify-between items-center text-xs py-2",
                    index < overview.departments.length - 1 && "border-b"
                  )}
                >
                  <span className="font-medium text-foreground">{department.name}</span>
                  <span className="text-muted-foreground">
                    {department.employeeCount}{" "}
                    {department.employeeCount === 1 ? "Employee" : "Employees"}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Action items</CardTitle>
            <CardDescription>Leave, HR requests, onboarding, and people on leave</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-lg border p-3 bg-muted/20 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-foreground">Pending leave approvals</p>
                <p className="text-[11px] text-muted-foreground">{pendingLeave.length} waiting</p>
              </div>
              <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                <Link href="/dashboard/leave">Review</Link>
              </Button>
            </div>
            <div className="rounded-lg border p-3 bg-muted/20 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-foreground">Open HR requests</p>
                <p className="text-[11px] text-muted-foreground">{openHrRequests} in the queue</p>
              </div>
              <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                <Link href="/dashboard/requests">Open</Link>
              </Button>
            </div>
            <div className="rounded-lg border p-3 bg-muted/20 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-foreground">Onboarding and leave today</p>
                <p className="text-[11px] text-muted-foreground">
                  {openOnboarding} onboarding · {onLeave} on leave
                </p>
              </div>
              <Badge variant="info">{fullName}</Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center space-x-2">
            <Megaphone className="h-4 w-4 text-primary" />
            <span>Announcements</span>
          </CardTitle>
          <CardDescription>Latest company updates and broadcasts</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {announcements.length === 0 ? (
            <p className="text-sm text-muted-foreground">No announcements yet.</p>
          ) : (
            announcements.slice(0, 3).map((announcement: Announcement) => (
              <div key={announcement.id} className="rounded-lg border bg-muted/20 p-4">
                <h4 className="text-sm font-semibold text-foreground">{announcement.title}</h4>
                <p className="mt-1 text-xs text-muted-foreground">{announcement.body}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

async function loadDirectReports(organizationId: string, managerEmployeeId: string) {
  const supabase = createClient();
  const { data } = await supabase
    .from("employees")
    .select("id, first_name, last_name, employment_status")
    .eq("organization_id", organizationId)
    .eq("manager_id", managerEmployeeId)
    .order("first_name", { ascending: true });
  return (data as Pick<Employee, "id" | "first_name" | "last_name" | "employment_status">[] | null) ?? [];
}

async function countTeamMembersOnLeave(organizationId: string, employeeIds: string[]) {
  if (employeeIds.length === 0) return 0;
  const supabase = createClient();
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await supabase
    .from("leave_requests")
    .select("employee_id")
    .eq("organization_id", organizationId)
    .eq("status", "approved")
    .in("employee_id", employeeIds)
    .lte("start_date", today)
    .gte("end_date", today);
  return new Set(((data as { employee_id: string }[] | null) ?? []).map((row) => row.employee_id)).size;
}

async function countOrganizationEmployees(organizationId: string) {
  const supabase = createClient();
  const { count } = await supabase
    .from("employees")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId);
  return count ?? 0;
}

async function loadLeaveEmployeeNames(organizationId: string | undefined, employeeIds: string[]) {
  const names = new Map<string, string>();
  if (!organizationId || employeeIds.length === 0) return names;

  const supabase = createClient();
  const { data } = await supabase
    .from("employees")
    .select("id, first_name, last_name")
    .eq("organization_id", organizationId)
    .in("id", employeeIds);

  for (const employee of (data as Pick<Employee, "id" | "first_name" | "last_name">[] | null) ?? []) {
    names.set(employee.id, formatFullName(employee.first_name, employee.last_name));
  }
  return names;
}

async function loadOnboardingPipeline(organizationId: string) {
  const supabase = createClient();
  const { data: assignments } = await supabase
    .from("onboarding_assignments")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("status", "in_progress")
    .order("started_at", { ascending: false })
    .limit(5);
  const rows = (assignments as OnboardingAssignment[] | null) ?? [];
  if (rows.length === 0) return [];

  const { data: employees } = await supabase
    .from("employees")
    .select("id, first_name, last_name")
    .eq("organization_id", organizationId)
    .in(
      "id",
      rows.map((row) => row.employee_id)
    );
  const people = (employees as Pick<Employee, "id" | "first_name" | "last_name">[] | null) ?? [];

  return rows.map((row) => {
    const person = people.find((employee) => employee.id === row.employee_id);
    return {
      id: row.id,
      name: person ? formatFullName(person.first_name, person.last_name) : "Employee",
      progress: row.progress_percent,
    };
  });
}

type DepartmentHeadcount = {
  id: string;
  name: string;
  employeeCount: number;
};

type OrganizationOverview = {
  employeeCount: number;
  activeDepartmentCount: number;
  activeUserCount: number;
  departments: DepartmentHeadcount[];
};

/**
 * Loads the signed-in organization's real headcount figures.
 * Returns null when any query fails so the dashboard can say so
 * instead of showing a number it cannot substantiate.
 */
async function loadOrganizationOverview(
  organizationId: string
): Promise<OrganizationOverview | null> {
  const supabase = createClient();

  const [employeeCountResult, departmentResult, activeUserCountResult] =
    await Promise.all([
      supabase
        .from("employees")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId),
      supabase
        .from("departments")
        .select("id, name")
        .eq("organization_id", organizationId)
        .eq("status", "active")
        .order("name", { ascending: true }),
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .eq("status", "active"),
    ]);

  if (
    employeeCountResult.error ||
    departmentResult.error ||
    activeUserCountResult.error
  ) {
    console.error("[dashboard overview error]:", {
      employees: employeeCountResult.error,
      departments: departmentResult.error,
      profiles: activeUserCountResult.error,
    });
    return null;
  }

  const activeDepartments = (departmentResult.data ?? []) as Array<{
    id: string;
    name: string;
  }>;

  const departments = await loadDepartmentHeadcounts(
    organizationId,
    activeDepartments
  );

  if (!departments) {
    return null;
  }

  return {
    employeeCount: employeeCountResult.count ?? 0,
    activeDepartmentCount: activeDepartments.length,
    activeUserCount: activeUserCountResult.count ?? 0,
    departments,
  };
}

/**
 * Counts employees per active department in memory. Skips the row fetch
 * entirely when the organization has no active departments.
 */
async function loadDepartmentHeadcounts(
  organizationId: string,
  activeDepartments: Array<{ id: string; name: string }>
): Promise<DepartmentHeadcount[] | null> {
  if (activeDepartments.length === 0) {
    return [];
  }

  const supabase = createClient();
  const { data, error } = await supabase
    .from("employees")
    .select("department_id")
    .eq("organization_id", organizationId);

  if (error) {
    console.error("[dashboard department headcount error]:", error);
    return null;
  }

  const countsByDepartment = new Map<string, number>();
  for (const employee of (data ?? []) as Array<{ department_id: string | null }>) {
    if (!employee.department_id) {
      continue;
    }
    countsByDepartment.set(
      employee.department_id,
      (countsByDepartment.get(employee.department_id) ?? 0) + 1
    );
  }

  return activeDepartments.map((department) => ({
    id: department.id,
    name: department.name,
    employeeCount: countsByDepartment.get(department.id) ?? 0,
  }));
}
