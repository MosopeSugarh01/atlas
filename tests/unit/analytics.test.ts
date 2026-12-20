import { describe, expect, it } from "vitest";
import { parseAnalyticsSnapshot } from "@/features/analytics/metrics";
import { auditActionLabel } from "@/features/audit/load";

describe("analytics snapshot parsing", () => {
  it("reads organization metrics from the RPC payload", () => {
    const snapshot = parseAnalyticsSnapshot({
      scope: "organization",
      headcount: 12,
      active: 10,
      onboarding_employees: 2,
      by_status: { active: 10, onboarding: 2 },
      by_employment_type: { full_time: 12 },
      departments: [{ name: "Engineering", count: 7 }],
      onboarding: { in_progress: 2, completed: 4, delayed: 1, completion_rate: 67 },
      leave: { approved_days: 9, pending: 1, peak_month: "Dec 2026" },
      hr_requests: { total: 5, open: 2, avg_resolution_hours: 18.5 },
    });

    expect(snapshot.headcount).toBe(12);
    expect(snapshot.departments[0]).toEqual({ name: "Engineering", count: 7 });
    expect(snapshot.leave.peak_month).toBe("Dec 2026");
    expect(snapshot.hr_requests.avg_resolution_hours).toBe(18.5);
  });

  it("keeps manager analytics scoped to the team", () => {
    expect(parseAnalyticsSnapshot({ scope: "team", headcount: 3 }).scope).toBe("team");
  });
});

describe("audit labels", () => {
  it("turns stored action keys into readable labels", () => {
    expect(auditActionLabel("leave.approved")).toBe("leave · approved");
    expect(auditActionLabel("employee.status_changed")).toBe("employee · status changed");
  });
});
