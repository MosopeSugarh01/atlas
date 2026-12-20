"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertCircle, Loader2, Mail, MailCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { inviteEmployeeAction } from "../actions/employee-invitation.actions";

/**
 * How long the control stays disabled after a send. This only guards against
 * repeat clicks in the open page. It is not a server-side rate limit.
 */
export const INVITATION_RESEND_COOLDOWN_MS = 60_000;

const SEND_FAILED = "The invitation could not be sent. Please try again.";

interface InviteEmployeeButtonProps {
  employeeId: string;
  employeeName: string;
  email: string;
  mode: "invite" | "resend";
}

export function InviteEmployeeButton({
  employeeId,
  employeeName,
  email,
  mode,
}: InviteEmployeeButtonProps) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentlySent, setRecentlySent] = useState(false);
  const sendLock = useRef(false);
  const cooldownTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (cooldownTimer.current) clearTimeout(cooldownTimer.current);
    };
  }, []);

  const isResend = mode === "resend";
  const confirmLabel = isResend ? "Resend invitation" : "Send invitation";

  const handleOpenChange = (nextOpen: boolean) => {
    if (sending) return;
    if (nextOpen) setError(null);
    setOpen(nextOpen);
  };

  const handleSend = async () => {
    if (sendLock.current) return;
    sendLock.current = true;
    setSending(true);
    setError(null);

    try {
      // Only the employee id is sent. The server resolves the organization,
      // the address, and whether this is a first invitation or a resend.
      const result = await inviteEmployeeAction({ employeeId });
      if (!result.success) {
        setError(result.message || SEND_FAILED);
        return;
      }

      toast.success(result.message || "Employee invitation sent.");
      setOpen(false);
      setRecentlySent(true);
      if (cooldownTimer.current) clearTimeout(cooldownTimer.current);
      cooldownTimer.current = setTimeout(() => {
        setRecentlySent(false);
        cooldownTimer.current = null;
      }, INVITATION_RESEND_COOLDOWN_MS);
    } catch {
      setError(SEND_FAILED);
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  };

  const triggerLabel = recentlySent ? "Sent" : isResend ? "Resend" : "Invite";
  const triggerName = recentlySent
    ? `Invitation sent to ${employeeName}`
    : isResend
      ? `Resend invitation to ${employeeName}`
      : `Invite ${employeeName}`;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 px-2 text-xs"
        disabled={recentlySent}
        aria-label={triggerName}
        onClick={() => handleOpenChange(true)}
      >
        {recentlySent ? (
          <MailCheck className="mr-1.5 h-3.5 w-3.5" />
        ) : (
          <Mail className="mr-1.5 h-3.5 w-3.5" />
        )}
        {triggerLabel}
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{isResend ? "Resend invitation?" : "Send invitation?"}</DialogTitle>
            <DialogDescription>
              {isResend
                ? `${employeeName} has not activated their account yet. A new activation link will be sent to ${email}.`
                : `${employeeName} will receive an email at ${email} with a link to set a password and activate their Atlas account.`}
            </DialogDescription>
          </DialogHeader>

          {error && (
            <Alert variant="destructive" className="py-2.5">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="text-xs">{error}</AlertDescription>
            </Alert>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={sending}
            >
              Cancel
            </Button>
            <Button type="button" onClick={handleSend} disabled={sending}>
              {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
