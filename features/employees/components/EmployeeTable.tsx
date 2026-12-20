"use client";

import { useState } from "react";
import { Employee, Department } from "@/types/database.types";
import { EmployeeDialog } from "./EmployeeDialog";
import { ImportEmployeesDialog } from "./ImportEmployeesDialog";
import { InviteEmployeeButton } from "./InviteEmployeeButton";
import type { InvitationControl } from "../invitations/invitation-controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Users, Plus, Search, Edit2, UserCheck, Briefcase } from "lucide-react";

export interface EmployeeWithRelations extends Employee {
  department?: Department | null;
  manager?: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
  } | null;
  /** Decided on the server. Absent means no invitation control is offered. */
  invitationControl?: InvitationControl;
}

interface EmployeeTableProps {
  employees: EmployeeWithRelations[];
  departments: Department[];
  canCreate: boolean;
  canEdit: boolean;
  canInvite?: boolean;
}

export function EmployeeTable({
  employees,
  departments,
  canCreate,
  canEdit,
  canInvite = false,
}: EmployeeTableProps) {
  const showActions = canEdit || canInvite;
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");

  const handleOpenCreate = () => {
    setSelectedEmp(null);
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (emp: Employee) => {
    setSelectedEmp(emp);
    setIsDialogOpen(true);
  };

  // Filtered employees
  const filteredEmployees = employees.filter((emp) => {
    const matchesSearch =
      `${emp.first_name} ${emp.last_name}`.toLowerCase().includes(searchQuery.toLowerCase()) ||
      emp.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (emp.employee_number || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
      (emp.job_title || "").toLowerCase().includes(searchQuery.toLowerCase());

    const matchesDept =
      deptFilter === "all" ||
      (deptFilter === "unassigned" ? !emp.department_id : emp.department_id === deptFilter);

    return matchesSearch && matchesDept;
  });

  const getStatusBadgeVariant = (status: string) => {
    switch (status) {
      case "active":
        return "success";
      case "onboarding":
        return "info";
      case "invited":
        return "secondary";
      case "suspended":
        return "warning";
      case "offboarded":
        return "destructive";
      default:
        return "outline";
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Employee Directory
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage organization personnel, department placement, and job details.
          </p>
        </div>

        {canCreate && (
          <div className="flex items-center gap-2">
            <ImportEmployeesDialog />
            <Button onClick={handleOpenCreate} size="sm" className="font-medium">
              <Plus className="mr-1.5 h-4 w-4" />
              Add Employee
            </Button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, email, employee #, or title..."
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="w-full sm:w-[200px]">
          <Select value={deptFilter} onValueChange={setDeptFilter}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="All Departments" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Departments</SelectItem>
              <SelectItem value="unassigned">Unassigned</SelectItem>
              {departments.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Employee Records Table */}
      {filteredEmployees.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center flex flex-col items-center justify-center">
            <div className="rounded-full bg-primary/10 p-3 text-primary mb-3">
              <Users className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">No employees found</h3>
            <p className="text-xs text-muted-foreground max-w-sm mt-1">
              {searchQuery || deptFilter !== "all"
                ? "Try clearing your search filters to view records."
                : "Add employee personnel records to build your organization directory."}
            </p>
            {canCreate && !searchQuery && deptFilter === "all" && (
              <Button onClick={handleOpenCreate} size="sm" className="mt-4">
                <Plus className="mr-1.5 h-4 w-4" />
                Add First Employee
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 text-xs">
                <TableHead className="w-[110px]">Emp #</TableHead>
                <TableHead>Employee</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Reporting Manager</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                {showActions && (
                  <TableHead className={canInvite ? "text-right w-[170px]" : "text-right w-[80px]"}>
                    Action
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredEmployees.map((emp) => (
                <TableRow key={emp.id} className="text-xs hover:bg-muted/40">
                  <TableCell className="font-mono font-medium text-foreground">
                    {emp.employee_number || "—"}
                  </TableCell>

                  <TableCell>
                    <div className="space-y-0.5">
                      <div className="font-semibold text-foreground">
                        {emp.first_name} {emp.last_name}
                      </div>
                      <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                        <span className="truncate max-w-[180px]">{emp.email}</span>
                        {emp.job_title && (
                          <>
                            <span>•</span>
                            <span className="flex items-center gap-1">
                              <Briefcase className="h-3 w-3 inline text-muted-foreground" />
                              {emp.job_title}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </TableCell>

                  <TableCell>
                    {emp.department ? (
                      <Badge variant="outline" className="font-normal text-[11px]">
                        {emp.department.name}
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground italic">Unassigned</span>
                    )}
                  </TableCell>

                  <TableCell>
                    {emp.manager ? (
                      <div className="flex items-center gap-1.5 text-foreground">
                        <UserCheck className="h-3.5 w-3.5 text-primary" />
                        <span>
                          {emp.manager.first_name} {emp.manager.last_name}
                        </span>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>

                  <TableCell className="capitalize text-muted-foreground">
                    {(emp.employment_type || "full_time").replace("_", " ")}
                  </TableCell>

                  <TableCell>
                    <Badge
                      variant={getStatusBadgeVariant(emp.employment_status)}
                      className="text-[10px] uppercase font-semibold"
                    >
                      {emp.employment_status}
                    </Badge>
                  </TableCell>

                  {showActions && (
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {canInvite &&
                          (emp.invitationControl === "invite" ||
                            emp.invitationControl === "resend") && (
                            <InviteEmployeeButton
                              employeeId={emp.id}
                              employeeName={`${emp.first_name} ${emp.last_name}`.trim()}
                              email={emp.email}
                              mode={emp.invitationControl}
                            />
                          )}
                        {canEdit && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenEdit(emp)}
                            className="h-8 w-8 p-0"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            <span className="sr-only">Edit</span>
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Employee Create / Edit Dialog */}
      <EmployeeDialog
        key={selectedEmp?.id ?? "new"}
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        employee={selectedEmp}
        departments={departments}
        allEmployees={employees}
      />
    </div>
  );
}
