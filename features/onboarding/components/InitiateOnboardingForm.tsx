"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { initiateOnboardingAction } from "../actions/onboarding.actions";

export function InitiateOnboardingForm({
  employees,
  templates,
}: {
  employees: { id: string; name: string }[];
  templates: { id: string; name: string }[];
}) {
  const [employeeId, setEmployeeId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    const result = await initiateOnboardingAction({
      employee_id: employeeId,
      template_id: templateId,
    });
    setSaving(false);
    if (!result.success) {
      toast.error(result.message ?? "Onboarding could not be started.");
      return;
    }
    toast.success(result.message ?? "Onboarding started.");
    setEmployeeId("");
    setTemplateId("");
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
      <Select value={employeeId} onValueChange={setEmployeeId}>
        <SelectTrigger aria-label="Employee">
          <SelectValue placeholder="Employee" />
        </SelectTrigger>
        <SelectContent>
          {employees.map((employee) => (
            <SelectItem key={employee.id} value={employee.id}>
              {employee.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={templateId} onValueChange={setTemplateId}>
        <SelectTrigger aria-label="Template">
          <SelectValue placeholder="Template" />
        </SelectTrigger>
        <SelectContent>
          {templates.map((template) => (
            <SelectItem key={template.id} value={template.id}>
              {template.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="submit" disabled={saving || !employeeId || !templateId}>
        {saving ? "Starting..." : "Start onboarding"}
      </Button>
    </form>
  );
}
