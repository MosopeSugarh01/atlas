import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DirectReportDisplay } from "../team";

function statusVariant(status: string) {
  switch (status) {
    case "Active":
      return "success" as const;
    case "Onboarding":
      return "info" as const;
    case "Invited":
      return "secondary" as const;
    case "Suspended":
      return "warning" as const;
    case "Offboarded":
      return "destructive" as const;
    default:
      return "outline" as const;
  }
}

export function DirectReportsTable({ reports }: { reports: DirectReportDisplay[] }) {
  return (
    <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50 text-xs">
            <TableHead>Name</TableHead>
            <TableHead>Employee Number</TableHead>
            <TableHead>Work Email</TableHead>
            <TableHead>Job Title</TableHead>
            <TableHead>Department</TableHead>
            <TableHead>Employment Type</TableHead>
            <TableHead>Employment Status</TableHead>
            <TableHead>Start Date</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {reports.map((report) => (
            <TableRow key={`${report.employeeNumber}-${report.email}`} className="text-xs">
              <TableCell className="font-semibold text-foreground">{report.name}</TableCell>
              <TableCell className="font-mono">{report.employeeNumber}</TableCell>
              <TableCell>{report.email}</TableCell>
              <TableCell>{report.jobTitle}</TableCell>
              <TableCell>
                {report.department === "—" ? (
                  <span className="text-muted-foreground italic">Unassigned</span>
                ) : (
                  <Badge variant="outline" className="font-normal text-[11px]">
                    {report.department}
                  </Badge>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground">{report.employmentType}</TableCell>
              <TableCell>
                <Badge
                  variant={statusVariant(report.employmentStatus)}
                  className="text-[10px] uppercase font-semibold"
                >
                  {report.employmentStatus}
                </Badge>
              </TableCell>
              <TableCell>{report.startDate}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
