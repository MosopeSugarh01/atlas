"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Department, Employee } from "@/types/database.types";
import { archiveDepartmentAction } from "../actions/department.actions";
import { DepartmentDialog } from "./DepartmentDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Building2,
  Users,
  UserCheck,
  Plus,
  Edit2,
  Archive,
  Loader2,
  FolderOpen,
} from "lucide-react";

export interface DepartmentWithStats extends Department {
  employee_count: number;
  department_head?: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
  } | null;
}

interface DepartmentListProps {
  departments: DepartmentWithStats[];
  employees: Employee[];
  canManage: boolean;
}

export function DepartmentList({
  departments,
  employees,
  canManage,
}: DepartmentListProps) {
  const [selectedDept, setSelectedDept] = useState<Department | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isArchivingId, setIsArchivingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const handleOpenCreate = () => {
    setSelectedDept(null);
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (dept: Department) => {
    setSelectedDept(dept);
    setIsDialogOpen(true);
  };

  const handleArchive = (dept: Department) => {
    if (!confirm(`Are you sure you want to archive the "${dept.name}" department?`)) {
      return;
    }

    setIsArchivingId(dept.id);
    startTransition(async () => {
      const result = await archiveDepartmentAction({ id: dept.id });
      setIsArchivingId(null);

      if (!result.success) {
        toast.error(result.message || "Failed to archive department.");
      } else {
        toast.success(result.message || "Department archived successfully.");
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Departments
          </h1>
          <p className="text-sm text-muted-foreground">
            Organize workforce structure, functional business units, and department leads.
          </p>
        </div>

        {canManage && (
          <Button onClick={handleOpenCreate} size="sm" className="font-medium">
            <Plus className="mr-1.5 h-4 w-4" />
            Add Department
          </Button>
        )}
      </div>

      {departments.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center flex flex-col items-center justify-center">
            <div className="rounded-full bg-primary/10 p-3 text-primary mb-3">
              <FolderOpen className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">No departments yet</h3>
            <p className="text-xs text-muted-foreground max-w-sm mt-1">
              Create departments like Engineering, Sales, or Human Resources to structure your team.
            </p>
            {canManage && (
              <Button onClick={handleOpenCreate} size="sm" className="mt-4">
                <Plus className="mr-1.5 h-4 w-4" />
                Create First Department
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {departments.map((dept) => {
            const isArchiving = isArchivingId === dept.id;
            return (
              <Card key={dept.id} className={dept.status === "archived" ? "opacity-70 bg-muted/30" : ""}>
                <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0">
                  <div className="space-y-1">
                    <CardTitle className="text-base font-bold flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-primary shrink-0" />
                      <span className="truncate">{dept.name}</span>
                    </CardTitle>
                    <p className="text-xs text-muted-foreground line-clamp-2 min-h-[32px]">
                      {dept.description || "No description provided."}
                    </p>
                  </div>
                  <Badge
                    variant={dept.status === "active" ? "success" : "secondary"}
                    className="text-[10px] uppercase ml-2 shrink-0"
                  >
                    {dept.status}
                  </Badge>
                </CardHeader>

                <CardContent className="pt-0 space-y-3">
                  <div className="border-t pt-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5" /> Team Size
                      </span>
                      <span className="font-semibold text-foreground">
                        {dept.employee_count} {dept.employee_count === 1 ? "Employee" : "Employees"}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <UserCheck className="h-3.5 w-3.5" /> Department Lead
                      </span>
                      <span className="font-medium text-foreground truncate max-w-[140px]">
                        {dept.department_head
                          ? `${dept.department_head.first_name} ${dept.department_head.last_name}`
                          : "Unassigned"}
                      </span>
                    </div>
                  </div>

                  {canManage && (
                    <div className="flex items-center justify-end gap-2 pt-2 border-t">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenEdit(dept)}
                        className="h-8 px-2.5 text-xs"
                      >
                        <Edit2 className="mr-1 h-3.5 w-3.5" />
                        Edit
                      </Button>

                      {dept.status === "active" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleArchive(dept)}
                          disabled={isArchiving}
                          className="h-8 px-2.5 text-xs text-muted-foreground hover:text-destructive"
                        >
                          {isArchiving ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <>
                              <Archive className="mr-1 h-3.5 w-3.5" />
                              Archive
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Department Create / Edit Dialog */}
      <DepartmentDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        department={selectedDept}
        employees={employees}
      />
    </div>
  );
}
