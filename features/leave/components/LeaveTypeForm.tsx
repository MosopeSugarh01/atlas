"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { saveLeaveTypeAction } from "../actions/leave.actions";
import type { LeaveType } from "@/types/database.types";

export function LeaveTypeForm({ leaveType }: { leaveType?: LeaveType | null }) {
  const [name, setName] = useState(leaveType?.name ?? "");
  const [annualDays, setAnnualDays] = useState(String(leaveType?.annual_days ?? 20));
  const [carriesOver, setCarriesOver] = useState(leaveType?.carries_over ?? false);
  const [maxCarryOver, setMaxCarryOver] = useState(String(leaveType?.max_carry_over ?? 0));
  const [requiresApproval, setRequiresApproval] = useState(leaveType?.requires_approval ?? true);
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    const result = await saveLeaveTypeAction({
      leave_type_id: leaveType?.id,
      name,
      annual_days: Number(annualDays),
      carries_over: carriesOver,
      max_carry_over: carriesOver ? Number(maxCarryOver) : 0,
      requires_approval: requiresApproval,
    });
    setSaving(false);
    if (!result.success) {
      toast.error(result.message ?? "The leave type could not be saved.");
      return;
    }
    toast.success(result.message ?? "Leave type saved.");
    router.refresh();
    if (!leaveType) {
      setName("");
      setAnnualDays("20");
      setCarriesOver(false);
      setMaxCarryOver("0");
      setRequiresApproval(true);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm">
        <span>Name</span>
        <Input value={name} onChange={(event) => setName(event.target.value)} required />
      </label>
      <label className="space-y-1 text-sm">
        <span>Annual days</span>
        <Input
          type="number"
          min={0}
          value={annualDays}
          onChange={(event) => setAnnualDays(event.target.value)}
          required
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={carriesOver} onCheckedChange={(value) => setCarriesOver(value === true)} />
        Unused days carry over
      </label>
      <label className="space-y-1 text-sm">
        <span>Maximum carry-over</span>
        <Input
          type="number"
          min={0}
          value={maxCarryOver}
          disabled={!carriesOver}
          onChange={(event) => setMaxCarryOver(event.target.value)}
        />
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <Checkbox
          checked={requiresApproval}
          onCheckedChange={(value) => setRequiresApproval(value === true)}
        />
        Requires manager approval
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={saving}>
          {leaveType ? "Save leave type" : "Add leave type"}
        </Button>
      </div>
    </form>
  );
}
