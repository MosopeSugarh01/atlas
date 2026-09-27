"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Employee, Department, EmploymentType, EmploymentStatus } from "@/types/database.types";
import {
  createEmployeeAction,
  updateEmployeeAction,
} from "../actions/employee.actions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";

interface EmployeeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee?: Employee | null;
  departments: Department[];
  allEmployees: Employee[];
}

export function EmployeeDialog({
  open,
  onOpenChange,
  employee,
  departments,
  allEmployees,
}: EmployeeDialogProps) {
  const [isPending, startTransition] = useTransition();
  const isEditing = !!employee;

  const [formData, setFormData] = useState({
    employee_number: employee?.employee_number || "",
    first_name: employee?.first_name || "",
    last_name: employee?.last_name || "",
    email: employee?.email || "",
    phone: employee?.phone || "",
    job_title: employee?.job_title || "",
    department_id: employee?.department_id || "none",
    manager_id: employee?.manager_id || "none",
    employment_type: (employee?.employment_type as EmploymentType) || "full_time",
    employment_status: (employee?.employment_status as EmploymentStatus) || "active",
    start_date: employee?.start_date || "",
  });

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleOpenChange = (newOpen: boolean) => {
    if (newOpen) {
      setFormData({
        employee_number: employee?.employee_number || "",
        first_name: employee?.first_name || "",
        last_name: employee?.last_name || "",
        email: employee?.email || "",
        phone: employee?.phone || "",
        job_title: employee?.job_title || "",
        department_id: employee?.department_id || "none",
        manager_id: employee?.manager_id || "none",
        employment_type: (employee?.employment_type as EmploymentType) || "full_time",
        employment_status: (employee?.employment_status as EmploymentStatus) || "active",
        start_date: employee?.start_date || "",
      });
      setFieldErrors({});
    }
    onOpenChange(newOpen);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});

    startTransition(async () => {
      const payload = {
        ...(isEditing ? { id: employee.id } : {}),
        employee_number: formData.employee_number,
        first_name: formData.first_name,
        last_name: formData.last_name,
        email: formData.email,
        phone: formData.phone || null,
        job_title: formData.job_title || null,
        department_id:
          formData.department_id && formData.department_id !== "none"
            ? formData.department_id
            : null,
        manager_id:
          formData.manager_id && formData.manager_id !== "none"
            ? formData.manager_id
            : null,
        employment_type: formData.employment_type,
        employment_status: formData.employment_status,
        start_date: formData.start_date || null,
      };

      const result = isEditing
        ? await updateEmployeeAction(payload)
        : await createEmployeeAction(payload);

      if (!result.success) {
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        toast.error(result.message || "Failed to save employee.");
      } else {
        toast.success(result.message || "Employee saved successfully.");
        onOpenChange(false);
      }
    });
  };

  // Filter out the current employee from manager options (an employee cannot be their own manager)
  const availableManagers = allEmployees.filter(
    (emp) => !isEditing || emp.id !== employee?.id
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[620px] max-h-[90vh] overflow-y-auto">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              {isEditing ? "Edit Employee" : "Add New Employee"}
            </DialogTitle>
            <DialogDescription>
              {isEditing
                ? "Update personnel information, placement, and job details."
                : "Create a foundational HR record for a new employee."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2 py-2">
            {/* Employee Number */}
            <div className="space-y-1.5">
              <label htmlFor="emp-num" className="text-xs font-semibold text-foreground">
                Employee Number <span className="text-destructive">*</span>
              </label>
              <Input
                id="emp-num"
                value={formData.employee_number}
                onChange={(e) =>
                  setFormData({ ...formData, employee_number: e.target.value })
                }
                placeholder="e.g. EMP-001"
                disabled={isPending}
                className={fieldErrors.employee_number ? "border-destructive" : ""}
              />
              {fieldErrors.employee_number && (
                <p className="text-[11px] text-destructive">
                  {fieldErrors.employee_number}
                </p>
              )}
            </div>

            {/* Email */}
            <div className="space-y-1.5">
              <label htmlFor="emp-email" className="text-xs font-semibold text-foreground">
                Work Email <span className="text-destructive">*</span>
              </label>
              <Input
                id="emp-email"
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="employee@company.com"
                disabled={isPending}
                className={fieldErrors.email ? "border-destructive" : ""}
              />
              {fieldErrors.email && (
                <p className="text-[11px] text-destructive">{fieldErrors.email}</p>
              )}
            </div>

            {/* First Name */}
            <div className="space-y-1.5">
              <label htmlFor="emp-fname" className="text-xs font-semibold text-foreground">
                First Name <span className="text-destructive">*</span>
              </label>
              <Input
                id="emp-fname"
                value={formData.first_name}
                onChange={(e) =>
                  setFormData({ ...formData, first_name: e.target.value })
                }
                placeholder="First name"
                disabled={isPending}
                className={fieldErrors.first_name ? "border-destructive" : ""}
              />
              {fieldErrors.first_name && (
                <p className="text-[11px] text-destructive">{fieldErrors.first_name}</p>
              )}
            </div>

            {/* Last Name */}
            <div className="space-y-1.5">
              <label htmlFor="emp-lname" className="text-xs font-semibold text-foreground">
                Last Name <span className="text-destructive">*</span>
              </label>
              <Input
                id="emp-lname"
                value={formData.last_name}
                onChange={(e) =>
                  setFormData({ ...formData, last_name: e.target.value })
                }
                placeholder="Last name"
                disabled={isPending}
                className={fieldErrors.last_name ? "border-destructive" : ""}
              />
              {fieldErrors.last_name && (
                <p className="text-[11px] text-destructive">{fieldErrors.last_name}</p>
              )}
            </div>

            {/* Phone */}
            <div className="space-y-1.5">
              <label htmlFor="emp-phone" className="text-xs font-semibold text-foreground">
                Phone Number
              </label>
              <Input
                id="emp-phone"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="+234 800 000 0000"
                disabled={isPending}
              />
            </div>

            {/* Job Title */}
            <div className="space-y-1.5">
              <label htmlFor="emp-job" className="text-xs font-semibold text-foreground">
                Job Title
              </label>
              <Input
                id="emp-job"
                value={formData.job_title}
                onChange={(e) =>
                  setFormData({ ...formData, job_title: e.target.value })
                }
                placeholder="e.g. Senior Software Engineer"
                disabled={isPending}
              />
            </div>

            {/* Department */}
            <div className="space-y-1.5">
              <label htmlFor="emp-dept" className="text-xs font-semibold text-foreground">
                Department
              </label>
              <Select
                value={formData.department_id}
                onValueChange={(val) =>
                  setFormData({ ...formData, department_id: val })
                }
                disabled={isPending}
              >
                <SelectTrigger id="emp-dept">
                  <SelectValue placeholder="Select department..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None (Unassigned)</SelectItem>
                  {departments
                    .filter((d) => d.status === "active" || d.id === employee?.department_id)
                    .map((dept) => (
                      <SelectItem key={dept.id} value={dept.id}>
                        {dept.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            {/* Manager */}
            <div className="space-y-1.5">
              <label htmlFor="emp-mgr" className="text-xs font-semibold text-foreground">
                Reporting Manager
              </label>
              <Select
                value={formData.manager_id}
                onValueChange={(val) => setFormData({ ...formData, manager_id: val })}
                disabled={isPending}
              >
                <SelectTrigger id="emp-mgr">
                  <SelectValue placeholder="Select manager..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None (No direct report)</SelectItem>
                  {availableManagers.map((mgr) => (
                    <SelectItem key={mgr.id} value={mgr.id}>
                      {mgr.first_name} {mgr.last_name} ({mgr.job_title || mgr.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldErrors.manager_id && (
                <p className="text-[11px] text-destructive">{fieldErrors.manager_id}</p>
              )}
            </div>

            {/* Employment Type */}
            <div className="space-y-1.5">
              <label htmlFor="emp-type" className="text-xs font-semibold text-foreground">
                Employment Type
              </label>
              <Select
                value={formData.employment_type}
                onValueChange={(val: EmploymentType) =>
                  setFormData({ ...formData, employment_type: val })
                }
                disabled={isPending}
              >
                <SelectTrigger id="emp-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="full_time">Full Time</SelectItem>
                  <SelectItem value="part_time">Part Time</SelectItem>
                  <SelectItem value="contract">Contract</SelectItem>
                  <SelectItem value="intern">Intern</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Employment Status */}
            <div className="space-y-1.5">
              <label htmlFor="emp-status" className="text-xs font-semibold text-foreground">
                Employment Status
              </label>
              <Select
                value={formData.employment_status}
                onValueChange={(val: EmploymentStatus) =>
                  setFormData({ ...formData, employment_status: val })
                }
                disabled={isPending}
              >
                <SelectTrigger id="emp-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="onboarding">Onboarding</SelectItem>
                  <SelectItem value="invited">Invited</SelectItem>
                  <SelectItem value="suspended">Suspended</SelectItem>
                  <SelectItem value="offboarded">Offboarded</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Start Date */}
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="emp-start" className="text-xs font-semibold text-foreground">
                Start Date
              </label>
              <Input
                id="emp-start"
                type="date"
                value={formData.start_date}
                onChange={(e) =>
                  setFormData({ ...formData, start_date: e.target.value })
                }
                disabled={isPending}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isEditing ? "Save Changes" : "Create Employee Record"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
