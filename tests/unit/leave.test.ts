import { describe, expect, it } from "vitest";
import {
  canSubmitLeaveRequest,
  leaveDurationDays,
  remainingLeaveDays,
} from "@/features/leave/duration";
import { saveLeaveTypeSchema, submitLeaveRequestSchema } from "@/features/leave/validations/leave.schema";

describe("leave duration", () => {
  it("excludes weekends and holidays", () => {
    expect(
      leaveDurationDays({
        startDate: "2026-12-24",
        endDate: "2026-12-28",
        holidays: ["2026-12-25"],
      })
    ).toBe(2);
  });

  it("returns zero when the range is only weekend days", () => {
    expect(
      leaveDurationDays({
        startDate: "2026-12-26",
        endDate: "2026-12-27",
        holidays: [],
      })
    ).toBe(0);
  });
});

describe("leave balances", () => {
  it("subtracts used and pending days from the allocation", () => {
    expect(remainingLeaveDays({ allocated: 20, used: 4, pending: 3 })).toBe(13);
  });

  it("blocks a request that exceeds the remaining balance", () => {
    expect(
      canSubmitLeaveRequest({
        durationDays: 5,
        remainingDays: 3,
        startDate: "2026-12-21",
        endDate: "2026-12-25",
      })
    ).toBe(false);
  });

  it("allows a same-year request that fits the balance", () => {
    expect(
      canSubmitLeaveRequest({
        durationDays: 2,
        remainingDays: 3,
        startDate: "2026-12-21",
        endDate: "2026-12-22",
      })
    ).toBe(true);
  });
});

describe("leave validation", () => {
  it("requires a leave type and dates", () => {
    expect(
      submitLeaveRequestSchema.safeParse({
        leave_type_id: "not-a-uuid",
        start_date: "2026-12-21",
        end_date: "2026-12-22",
      }).success
    ).toBe(false);
  });

  it("accepts a leave type with annual days and carry-over", () => {
    expect(
      saveLeaveTypeSchema.safeParse({
        name: "Annual Leave",
        annual_days: 20,
        carries_over: true,
        max_carry_over: 5,
        requires_approval: true,
      }).success
    ).toBe(true);
  });
});
