"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { submitLeaveRequestAction } from "../actions/leave.actions";
import { canSubmitLeaveRequest, leaveDurationDays, remainingLeaveDays } from "../duration";
import type { LeaveBalance, LeaveType } from "@/types/database.types";

export function LeaveRequestForm({
  leaveTypes,
  balances,
  holidays,
}: {
  leaveTypes: LeaveType[];
  balances: LeaveBalance[];
  holidays: string[];
}) {
  const activeTypes = leaveTypes.filter((type) => type.status === "active");
  const [leaveTypeId, setLeaveTypeId] = useState(activeTypes[0]?.id ?? "");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const selectedType = activeTypes.find((type) => type.id === leaveTypeId) ?? null;
  const balance = balances.find((row) => row.leave_type_id === leaveTypeId) ?? null;
  const duration = useMemo(
    () => leaveDurationDays({ startDate, endDate, holidays }),
    [startDate, endDate, holidays]
  );
  const remaining = balance ? remainingLeaveDays(balance) : 0;
  const canSubmit = canSubmitLeaveRequest({
    durationDays: duration,
    remainingDays: remaining,
    startDate,
    endDate,
  });

  async function submit() {
    setSaving(true);
    const result = await submitLeaveRequestAction({
      leave_type_id: leaveTypeId,
      start_date: startDate,
      end_date: endDate,
      reason,
    });
    setSaving(false);
    setConfirmOpen(false);
    if (!result.success) {
      toast.error(result.message ?? "The leave request could not be submitted.");
      return;
    }
    toast.success(result.message ?? "Leave request submitted.");
    setStartDate("");
    setEndDate("");
    setReason("");
    router.refresh();
  }

  if (activeTypes.length === 0) {
    return <p className="text-sm text-muted-foreground">No leave types are available yet.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span>Leave type</span>
          <Select value={leaveTypeId} onValueChange={setLeaveTypeId}>
            <SelectTrigger>
              <SelectValue placeholder="Choose a leave type" />
            </SelectTrigger>
            <SelectContent>
              {activeTypes.map((type) => (
                <SelectItem key={type.id} value={type.id}>
                  {type.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <div className="text-sm text-muted-foreground self-end pb-2">
          {remaining} day{remaining === 1 ? "" : "s"} remaining
          {selectedType ? ` for ${selectedType.name}` : ""}
        </div>
        <label className="space-y-1 text-sm">
          <span>Start date</span>
          <Input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        </label>
        <label className="space-y-1 text-sm">
          <span>End date</span>
          <Input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
        </label>
      </div>
      <label className="space-y-1 text-sm block">
        <span>Reason</span>
        <Textarea value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <p className="text-sm text-muted-foreground">
        Duration: {duration} working day{duration === 1 ? "" : "s"}, excluding weekends and holidays.
      </p>
      <Button type="button" disabled={!canSubmit} onClick={() => setConfirmOpen(true)}>
        Request leave
      </Button>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit this leave request?</DialogTitle>
            <DialogDescription>
              {selectedType?.name ?? "Leave"} from {startDate} to {endDate} uses {duration} working
              day{duration === 1 ? "" : "s"}.
              {selectedType?.requires_approval
                ? " It will be sent to your manager for approval."
                : " This leave type does not require approval."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button disabled={saving} onClick={submit}>
              Confirm request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
