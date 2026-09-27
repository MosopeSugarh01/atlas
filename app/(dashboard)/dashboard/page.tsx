import { requireAuth } from "@/lib/auth/server";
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

export default async function DashboardPage() {
  const session = await requireAuth();
  const { profile, role, organization } = session;
  const firstName = profile?.first_name || "there";
  const fullName = formatFullName(profile?.first_name, profile?.last_name);

  // 1. Employee Dashboard Foundation (Section 16)
  if (role === "employee") {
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
            value="18 Days"
            description="Annual leave remaining for this year"
            icon={CalendarDays}
          />
          <StatCard
            title="Pending Requests"
            value="1"
            description="HR inquiries or applications active"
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
                <Badge variant="outline">2 Remaining</Badge>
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

              <div className="flex items-start space-x-3 rounded-lg border p-3 bg-muted/20">
                <Clock className="h-4 w-4 text-amber-600 mt-0.5" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-foreground">Submit onboarding document</p>
                  <p className="text-xs text-muted-foreground">Upload identification document</p>
                </div>
                <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                  <Link href="/dashboard/onboarding">View</Link>
                </Button>
              </div>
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
            <CardContent>
              <div className="rounded-lg border bg-muted/20 p-4">
                <div className="flex items-center justify-between">
                  <Badge variant="info" className="text-[10px]">Company Broadcast</Badge>
                  <span className="text-[11px] text-muted-foreground">Today</span>
                </div>
                <h4 className="mt-2 text-sm font-semibold text-foreground">
                  Welcome to the Atlas Platform
                </h4>
                <p className="mt-1 text-xs text-muted-foreground">
                  Your organization is now powered by Atlas for leave management, documents, and HR self-service.
                </p>
              </div>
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
            value="6 Members"
            description="Direct reports in your team"
            icon={Users}
          />
          <StatCard
            title="Pending Approvals"
            value="2 Requests"
            description="Leave requests awaiting your review"
            icon={Clock}
          />
          <StatCard
            title="Team Availability"
            value="100%"
            description="All team members active today"
            icon={CheckCircle2}
          />
          <StatCard
            title="Onboarding Hires"
            value="1 In Progress"
            description="New hire completing tasks"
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
              <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/20">
                <div>
                  <p className="text-sm font-semibold text-foreground">Chidi Anozie</p>
                  <p className="text-xs text-muted-foreground">Annual Leave • 3 Days (Next Week)</p>
                </div>
                <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                  <Link href="/dashboard/leave">Review</Link>
                </Button>
              </div>
              <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/20">
                <div>
                  <p className="text-sm font-semibold text-foreground">Fatima Bello</p>
                  <p className="text-xs text-muted-foreground">Medical Leave • 1 Day</p>
                </div>
                <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                  <Link href="/dashboard/leave">Review</Link>
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* My Team */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">My Team</CardTitle>
              <CardDescription>Direct reports overview and status</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <div className="flex items-center justify-between text-xs py-1.5 border-b">
                <span className="font-medium text-foreground">Chidi Anozie</span>
                <Badge variant="success">Active</Badge>
              </div>
              <div className="flex items-center justify-between text-xs py-1.5 border-b">
                <span className="font-medium text-foreground">Fatima Bello</span>
                <Badge variant="success">Active</Badge>
              </div>
              <div className="flex items-center justify-between text-xs py-1.5">
                <span className="font-medium text-foreground">Emeka Okafor</span>
                <Badge variant="info">Onboarding</Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // 3. HR Admin Dashboard Foundation (Section 16)
  if (role === "hr_admin") {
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
            value="48"
            description="Active workforce headcount"
            icon={Users}
          />
          <StatCard
            title="Pending Requests"
            value="5"
            description="Open tickets in HR queue"
            icon={LifeBuoy}
          />
          <StatCard
            title="Currently On Leave"
            value="3"
            description="Employees on approved leave"
            icon={CalendarDays}
          />
          <StatCard
            title="Active Onboarding"
            value="4"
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
                <Badge variant="outline">5 Open</Badge>
              </CardTitle>
              <CardDescription>Service inquiries and document requests from staff</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/20">
                <div>
                  <p className="text-sm font-semibold text-foreground">Employment Letter Request</p>
                  <p className="text-xs text-muted-foreground">Requester: Tunde Davies • Priority: Normal</p>
                </div>
                <Badge variant="warning">Pending</Badge>
              </div>
              <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/20">
                <div>
                  <p className="text-sm font-semibold text-foreground">Benefits Inquiry</p>
                  <p className="text-xs text-muted-foreground">Requester: Zainab Musa • Priority: High</p>
                </div>
                <Badge variant="info">In Review</Badge>
              </div>
            </CardContent>
          </Card>

          {/* Onboarding Overview */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Onboarding Pipelines</CardTitle>
              <CardDescription>New employee checklist progress</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="rounded-lg border p-3 bg-muted/20 space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-foreground">Samuel Adeyemi (Engineering)</span>
                  <span className="text-muted-foreground">75% Complete</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-primary rounded-full w-3/4" />
                </div>
              </div>
              <div className="rounded-lg border p-3 bg-muted/20 space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-foreground">Ngozi Eze (Marketing)</span>
                  <span className="text-muted-foreground">40% Complete</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-primary rounded-full w-2/5" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // 4. Organization Admin Dashboard Foundation (Section 16)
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
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Employees"
          value="48"
          description="Enrolled in organization"
          icon={Users}
        />
        <StatCard
          title="Departments"
          value="6"
          description="Active organizational units"
          icon={Building2}
        />
        <StatCard
          title="Pending Requests"
          value="5"
          description="Cross-department HR tickets"
          icon={LifeBuoy}
        />
        <StatCard
          title="Active Users"
          value="42"
          description="Active profile credentials"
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
            <div className="flex justify-between items-center text-xs py-2 border-b">
              <span className="font-medium text-foreground">Engineering</span>
              <span className="text-muted-foreground">18 Employees</span>
            </div>
            <div className="flex justify-between items-center text-xs py-2 border-b">
              <span className="font-medium text-foreground">Product & Design</span>
              <span className="text-muted-foreground">8 Employees</span>
            </div>
            <div className="flex justify-between items-center text-xs py-2 border-b">
              <span className="font-medium text-foreground">Operations & HR</span>
              <span className="text-muted-foreground">10 Employees</span>
            </div>
            <div className="flex justify-between items-center text-xs py-2">
              <span className="font-medium text-foreground">Sales & Marketing</span>
              <span className="text-muted-foreground">12 Employees</span>
            </div>
          </CardContent>
        </Card>

        {/* HR Activity & Security Foundation */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">System Foundation & Governance</CardTitle>
            <CardDescription>Row-Level Security & RBAC Configuration</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-lg border p-3 bg-muted/20 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-foreground">PostgreSQL Multi-Tenant RLS</p>
                <p className="text-[11px] text-muted-foreground">Tenant isolation active</p>
              </div>
              <Badge variant="success">Enforced</Badge>
            </div>
            <div className="rounded-lg border p-3 bg-muted/20 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-foreground">Server-Side Authorization</p>
                <p className="text-[11px] text-muted-foreground">4 core system roles active</p>
              </div>
              <Badge variant="success">Active</Badge>
            </div>
            <div className="rounded-lg border p-3 bg-muted/20 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-foreground">Organization Admin Access</p>
                <p className="text-[11px] text-muted-foreground">{fullName}</p>
              </div>
              <Badge variant="info">Owner</Badge>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
