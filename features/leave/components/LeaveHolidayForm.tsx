"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteLeaveHolidayAction, saveLeaveHolidayAction } from "../actions/leave.actions";
import type { LeaveHoliday } from "@/types/database.types";

export function LeaveHolidayForm() {
  const [name, setName] = useState("");
  const [holidayDate, setHolidayDate] = useState("");
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    const result = await saveLeaveHolidayAction({ holiday_date: holidayDate, name });
    setSaving(false);
    if (!result.success) {
      toast.error(result.message ?? "The holiday could not be saved.");
      return;
    }
    toast.success(result.message ?? "Holiday saved.");
    setName("");
    setHolidayDate("");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
      <Input
        type="date"
        value={holidayDate}
        onChange={(event) => setHolidayDate(event.target.value)}
        required
      />
      <Input
        placeholder="Holiday name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        required
      />
      <Button type="submit" disabled={saving}>
        Add holiday
      </Button>
    </form>
  );
}

export function DeleteHolidayButton({ holiday }: { holiday: LeaveHoliday }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function remove() {
    setSaving(true);
    const result = await deleteLeaveHolidayAction({ holiday_id: holiday.id });
    setSaving(false);
    if (!result.success) toast.error(result.message ?? "The holiday could not be removed.");
    else {
      toast.success(result.message ?? "Holiday removed.");
      router.refresh();
    }
  }

  return (
    <Button size="sm" variant="outline" disabled={saving} onClick={remove}>
      Remove
    </Button>
  );
}
