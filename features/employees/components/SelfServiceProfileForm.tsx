"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { updateMyEmployeeProfileAction } from "../actions/self-service.actions";

export interface SelfServiceReadOnlyDetails {
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string;
  department: string;
  manager: string;
  employmentType: string;
  employmentStatus: string;
  startDate: string;
}

interface SelfServiceProfileFormProps {
  phone: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  readOnly: SelfServiceReadOnlyDetails;
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-foreground">{label}</p>
      <p className="rounded-md border bg-muted/30 px-3 py-2 text-sm text-foreground">{value}</p>
    </div>
  );
}

export function SelfServiceProfileForm({
  phone,
  address,
  emergencyContactName,
  emergencyContactPhone,
  readOnly,
}: SelfServiceProfileFormProps) {
  const [isPending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formData, setFormData] = useState({
    phone: phone || "",
    address: address || "",
    emergency_contact_name: emergencyContactName || "",
    emergency_contact_phone: emergencyContactPhone || "",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});

    startTransition(async () => {
      const result = await updateMyEmployeeProfileAction({
        phone: formData.phone,
        address: formData.address,
        emergency_contact_name: formData.emergency_contact_name,
        emergency_contact_phone: formData.emergency_contact_phone,
      });

      if (!result.success) {
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        toast.error(result.message || "Failed to update your profile.");
      } else {
        toast.success(result.message || "Your personal details were updated.");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Personal Information</CardTitle>
          <CardDescription>
            Your name is maintained by HR. You can update your phone number and address.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <ReadOnlyField label="First name" value={readOnly.firstName} />
          <ReadOnlyField label="Last name" value={readOnly.lastName} />
          <div className="space-y-1.5">
            <label htmlFor="phone" className="text-xs font-semibold text-foreground">
              Phone
            </label>
            <Input
              id="phone"
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              disabled={isPending}
              placeholder="08012345678"
              maxLength={30}
              className={fieldErrors.phone ? "border-destructive" : ""}
            />
            {fieldErrors.phone && (
              <p className="text-[11px] text-destructive">{fieldErrors.phone}</p>
            )}
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="address" className="text-xs font-semibold text-foreground">
              Address
            </label>
            <Textarea
              id="address"
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              disabled={isPending}
              placeholder="Street, city, state"
              maxLength={500}
              className={fieldErrors.address ? "border-destructive" : ""}
            />
            {fieldErrors.address && (
              <p className="text-[11px] text-destructive">{fieldErrors.address}</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Employment Information</CardTitle>
          <CardDescription>
            Employment details are read-only. Contact HR if something needs to change.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <ReadOnlyField label="Employee number" value={readOnly.employeeNumber} />
          <ReadOnlyField label="Work email" value={readOnly.email} />
          <ReadOnlyField label="Job title" value={readOnly.jobTitle} />
          <ReadOnlyField label="Department" value={readOnly.department} />
          <ReadOnlyField label="Manager" value={readOnly.manager} />
          <ReadOnlyField label="Employment type" value={readOnly.employmentType} />
          <ReadOnlyField label="Employment status" value={readOnly.employmentStatus} />
          <ReadOnlyField label="Start date" value={readOnly.startDate} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Emergency Contact</CardTitle>
          <CardDescription>Who we should reach if we cannot contact you.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="emergency-name" className="text-xs font-semibold text-foreground">
              Name
            </label>
            <Input
              id="emergency-name"
              value={formData.emergency_contact_name}
              onChange={(e) =>
                setFormData({ ...formData, emergency_contact_name: e.target.value })
              }
              disabled={isPending}
              placeholder="Contact name"
              maxLength={100}
              className={fieldErrors.emergency_contact_name ? "border-destructive" : ""}
            />
            {fieldErrors.emergency_contact_name && (
              <p className="text-[11px] text-destructive">{fieldErrors.emergency_contact_name}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="emergency-phone" className="text-xs font-semibold text-foreground">
              Phone
            </label>
            <Input
              id="emergency-phone"
              value={formData.emergency_contact_phone}
              onChange={(e) =>
                setFormData({ ...formData, emergency_contact_phone: e.target.value })
              }
              disabled={isPending}
              placeholder="08012345678"
              maxLength={30}
              className={fieldErrors.emergency_contact_phone ? "border-destructive" : ""}
            />
            {fieldErrors.emergency_contact_phone && (
              <p className="text-[11px] text-destructive">
                {fieldErrors.emergency_contact_phone}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          Save personal details
        </Button>
      </div>
    </form>
  );
}
