export function isWeekend(date: Date): boolean {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

export function toUtcDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1));
}

export function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function leaveDurationDays(input: {
  startDate: string;
  endDate: string;
  holidays: readonly string[];
}): number {
  if (!input.startDate || !input.endDate || input.endDate < input.startDate) {
    return 0;
  }

  const holidays = new Set(input.holidays);
  const cursor = toUtcDate(input.startDate);
  const end = toUtcDate(input.endDate);
  let count = 0;

  while (cursor.getTime() <= end.getTime()) {
    const key = formatUtcDate(cursor);
    if (!isWeekend(cursor) && !holidays.has(key)) {
      count += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return count;
}

export function remainingLeaveDays(balance: {
  allocated: number;
  used: number;
  pending: number;
}): number {
  return Math.max(balance.allocated - balance.used - balance.pending, 0);
}

export function canSubmitLeaveRequest(input: {
  durationDays: number;
  remainingDays: number;
  startDate: string;
  endDate: string;
}): boolean {
  return (
    input.durationDays > 0 &&
    input.remainingDays >= input.durationDays &&
    Boolean(input.startDate) &&
    Boolean(input.endDate) &&
    input.endDate >= input.startDate &&
    input.startDate.slice(0, 4) === input.endDate.slice(0, 4)
  );
}
