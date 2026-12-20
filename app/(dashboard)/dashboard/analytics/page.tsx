import { requireAuth } from "@/lib/auth/server";
import { hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/shared/StatCard";
import { Users, UserCheck, CalendarDays, LifeBuoy } from "lucide-react";
import { loadAnalyticsSnapshot } from "@/features/analytics/load";
import { labelEmploymentStatus, labelEmploymentType } from "@/features/analytics/metrics";

export default async function AnalyticsPage() {
  const session = await requireAuth();

  if (!hasPermission(session.permissions, PERMISSIONS.ANALYTICS_VIEW)) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Analytics & Reports</h1>
        <p className="text-sm text-muted-foreground">You do not have access to analytics.</p>
      </div>
    );
  }

  const snapshot = await loadAnalyticsSnapshot();
  const scopeLabel = snapshot?.scope === "team" ? "Direct team" : "Organization";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Analytics & Reports</h1>
        <p className="text-sm text-muted-foreground">
          {scopeLabel} headcount, onboarding, leave, and HR request metrics.
        </p>
      </div>

      {!snapshot ? (
        <p className="text-sm text-muted-foreground">Analytics could not be loaded. Apply the Phase 9 migration and refresh.</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard title="Headcount" value={snapshot.headcount} description={`${snapshot.active} active`} icon={Users} />
            <StatCard
              title="Onboarding completion"
              value={`${snapshot.onboarding.completion_rate}%`}
              description={`${snapshot.onboarding.delayed} delayed`}
              icon={UserCheck}
            />
            <StatCard
              title="Approved leave"
              value={`${snapshot.leave.approved_days} days`}
              description={snapshot.leave.peak_month ? `Peak: ${snapshot.leave.peak_month}` : "No approved leave this year"}
              icon={CalendarDays}
            />
            <StatCard
              title="HR requests"
              value={snapshot.hr_requests.total}
              description={
                snapshot.hr_requests.avg_resolution_hours === null
                  ? `${snapshot.hr_requests.open} open`
                  : `${snapshot.hr_requests.open} open · ${snapshot.hr_requests.avg_resolution_hours}h avg`
              }
              icon={LifeBuoy}
            />
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Department distribution</CardTitle>
                <CardDescription>Employees in each department</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {snapshot.departments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No department data yet.</p>
                ) : (
                  snapshot.departments.map((department) => (
                    <div key={department.name} className="flex items-center justify-between text-sm">
                      <span>{department.name}</span>
                      <span className="text-muted-foreground">{department.count}</span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Workforce summary</CardTitle>
                <CardDescription>Status and employment type</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  {Object.entries(snapshot.by_status).map(([status, count]) => (
                    <div key={status} className="flex items-center justify-between text-sm">
                      <span className="capitalize">{labelEmploymentStatus(status)}</span>
                      <span className="text-muted-foreground">{count}</span>
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  {Object.entries(snapshot.by_employment_type).map(([type, count]) => (
                    <div key={type} className="flex items-center justify-between text-sm">
                      <span className="capitalize">{labelEmploymentType(type)}</span>
                      <span className="text-muted-foreground">{count}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Onboarding</CardTitle>
                <CardDescription>Completion and delays</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between"><span>In progress</span><span>{snapshot.onboarding.in_progress}</span></div>
                <div className="flex justify-between"><span>Completed</span><span>{snapshot.onboarding.completed}</span></div>
                <div className="flex justify-between"><span>Delayed over 14 days</span><span>{snapshot.onboarding.delayed}</span></div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Leave usage</CardTitle>
                <CardDescription>Approved days and pending requests this year</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between"><span>Approved days</span><span>{snapshot.leave.approved_days}</span></div>
                <div className="flex justify-between"><span>Pending requests</span><span>{snapshot.leave.pending}</span></div>
                <div className="flex justify-between"><span>Peak absence period</span><span>{snapshot.leave.peak_month ?? "None"}</span></div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
