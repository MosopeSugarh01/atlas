"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Department, Employee } from "@/types/database.types";
import {
  createDepartmentAction,
  updateDepartmentAction,
} from "../actions/department.actions";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";

interface DepartmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  department?: Department | null;
  employees: Employee[];
}

export function DepartmentDialog({
  open,
  onOpenChange,
  department,
  employees,
}: DepartmentDialogProps) {
  const [isPending, startTransition] = useTransition();
  const isEditing = !!department;

  const [formData, setFormData] = useState({
    name: department?.name || "",
    description: department?.description || "",
    department_head_id: department?.department_head_id || "none",
    status: department?.status || "active",
  });

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Reset form when dialog opens with/without department
  const handleOpenChange = (newOpen: boolean) => {
    if (newOpen) {
      setFormData({
        name: department?.name || "",
        description: department?.description || "",
        department_head_id: department?.department_head_id || "none",
        status: department?.status || "active",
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
        ...(isEditing ? { id: department.id, status: formData.status } : {}),
        name: formData.name,
        description: formData.description || null,
        department_head_id:
          formData.department_head_id && formData.department_head_id !== "none"
            ? formData.department_head_id
            : null,
      };

      const result = isEditing
        ? await updateDepartmentAction(payload)
        : await createDepartmentAction(payload);

      if (!result.success) {
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        toast.error(result.message || "Failed to save department.");
      } else {
        toast.success(result.message || "Department saved successfully.");
        onOpenChange(false);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              {isEditing ? "Edit Department" : "Create New Department"}
            </DialogTitle>
            <DialogDescription>
              {isEditing
                ? "Update organizational department settings and leadership."
                : "Add a functional business unit or department to your workspace."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 py-2">
            <div className="space-y-1.5">
              <label htmlFor="dept-name" className="text-xs font-semibold text-foreground">
                Department Name <span className="text-destructive">*</span>
              </label>
              <Input
                id="dept-name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. Human Resources, Engineering, Operations"
                disabled={isPending}
                className={fieldErrors.name ? "border-destructive" : ""}
              />
              {fieldErrors.name && (
                <p className="text-[11px] text-destructive">{fieldErrors.name}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dept-desc" className="text-xs font-semibold text-foreground">
                Description
              </label>
              <Textarea
                id="dept-desc"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Key responsibilities and organizational scope..."
                rows={3}
                disabled={isPending}
                className={fieldErrors.description ? "border-destructive" : ""}
              />
              {fieldErrors.description && (
                <p className="text-[11px] text-destructive">{fieldErrors.description}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dept-head" className="text-xs font-semibold text-foreground">
                Department Head (Optional)
              </label>
              <Select
                value={formData.department_head_id}
                onValueChange={(val) => setFormData({ ...formData, department_head_id: val })}
                disabled={isPending}
              >
                <SelectTrigger id="dept-head">
                  <SelectValue placeholder="Select an employee..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None (Unassigned)</SelectItem>
                  {employees.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.first_name} {emp.last_name} ({emp.job_title || emp.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldErrors.department_head_id && (
                <p className="text-[11px] text-destructive">{fieldErrors.department_head_id}</p>
              )}
            </div>

            {isEditing && (
              <div className="space-y-1.5">
                <label htmlFor="dept-status" className="text-xs font-semibold text-foreground">
                  Status
                </label>
                <Select
                  value={formData.status}
                  onValueChange={(val: "active" | "archived") =>
                    setFormData({ ...formData, status: val })
                  }
                  disabled={isPending}
                >
                  <SelectTrigger id="dept-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="archived">Archived</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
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
              {isEditing ? "Save Changes" : "Create Department"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
