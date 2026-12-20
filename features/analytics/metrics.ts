export type AnalyticsSnapshot = {
  scope: "organization" | "team";
  headcount: number;
  active: number;
  onboarding_employees: number;
  by_status: Record<string, number>;
  by_employment_type: Record<string, number>;
  departments: { name: string; count: number }[];
  onboarding: {
    in_progress: number;
    completed: number;
    delayed: number;
    completion_rate: number;
  };
  leave: {
    approved_days: number;
    pending: number;
    peak_month: string | null;
  };
  hr_requests: {
    total: number;
    open: number;
    avg_resolution_hours: number | null;
  };
};

const EMPTY_SNAPSHOT: AnalyticsSnapshot = {
  scope: "organization",
  headcount: 0,
  active: 0,
  onboarding_employees: 0,
  by_status: {},
  by_employment_type: {},
  departments: [],
  onboarding: { in_progress: 0, completed: 0, delayed: 0, completion_rate: 0 },
  leave: { approved_days: 0, pending: 0, peak_month: null },
  hr_requests: { total: 0, open: 0, avg_resolution_hours: null },
};

function asNumber(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function asCountMap(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, count]) => [key, asNumber(count)])
  );
}

export function parseAnalyticsSnapshot(value: unknown): AnalyticsSnapshot {
  if (!value || typeof value !== "object") return EMPTY_SNAPSHOT;
  const row = value as Record<string, unknown>;
  const onboarding = (row.onboarding ?? {}) as Record<string, unknown>;
  const leave = (row.leave ?? {}) as Record<string, unknown>;
  const hr = (row.hr_requests ?? {}) as Record<string, unknown>;
  const departments = Array.isArray(row.departments)
    ? row.departments
        .map((item) => {
          const department = item as Record<string, unknown>;
          return { name: String(department.name ?? "Unassigned"), count: asNumber(department.count) };
        })
        .filter((item) => item.name)
    : [];

  return {
    scope: row.scope === "team" ? "team" : "organization",
    headcount: asNumber(row.headcount),
    active: asNumber(row.active),
    onboarding_employees: asNumber(row.onboarding_employees),
    by_status: asCountMap(row.by_status),
    by_employment_type: asCountMap(row.by_employment_type),
    departments,
    onboarding: {
      in_progress: asNumber(onboarding.in_progress),
      completed: asNumber(onboarding.completed),
      delayed: asNumber(onboarding.delayed),
      completion_rate: asNumber(onboarding.completion_rate),
    },
    leave: {
      approved_days: asNumber(leave.approved_days),
      pending: asNumber(leave.pending),
      peak_month: leave.peak_month ? String(leave.peak_month) : null,
    },
    hr_requests: {
      total: asNumber(hr.total),
      open: asNumber(hr.open),
      avg_resolution_hours:
        hr.avg_resolution_hours === null || hr.avg_resolution_hours === undefined
          ? null
          : asNumber(hr.avg_resolution_hours),
    },
  };
}

export function labelEmploymentType(value: string) {
  return value.replace(/_/g, " ");
}

export function labelEmploymentStatus(value: string) {
  return value.replace(/_/g, " ");
}
