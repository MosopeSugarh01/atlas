"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  commitEmployeeImportAction,
  previewEmployeeImportAction,
} from "../actions/import.actions";
import type { EmployeeImportPreview } from "../import-csv";

export function ImportEmployeesDialog() {
  const router = useRouter();
  const commitLock = useRef(false);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [preview, setPreview] = useState<EmployeeImportPreview | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isPreviewing, startPreview] = useTransition();
  const [isCommitting, startCommit] = useTransition();

  const isBusy = isPreviewing || isCommitting;
  const canCommit =
    !!file &&
    !!preview &&
    preview.totalRows > 0 &&
    preview.invalidRows === 0 &&
    preview.errors.length === 0 &&
    !isBusy;

  const reset = () => {
    setFile(null);
    setPreview(null);
    setFormError(null);
    setInputKey((current) => current + 1);
    commitLock.current = false;
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (isBusy) {
      return;
    }
    if (!nextOpen) {
      reset();
    }
    setOpen(nextOpen);
  };

  const handleFileChange = (nextFile: File | null) => {
    setFile(nextFile);
    setPreview(null);
    setFormError(null);
  };

  const handlePreview = () => {
    if (!file || isBusy) {
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    startPreview(async () => {
      const result = await previewEmployeeImportAction(formData);
      if (!result.success || !result.data) {
        const message = result.message || "The CSV file could not be previewed.";
        setFormError(message);
        setPreview(null);
        toast.error(message);
        return;
      }

      setFormError(null);
      setPreview(result.data);
    });
  };

  const handleCommit = () => {
    if (!file || !canCommit || commitLock.current) {
      return;
    }

    commitLock.current = true;
    const formData = new FormData();
    formData.append("file", file);

    startCommit(async () => {
      try {
        const result = await commitEmployeeImportAction(formData);
        if (!result.success) {
          const message = result.message || "Employees were not imported.";
          if (result.data?.preview) {
            setPreview(result.data.preview);
          }
          setFormError(message);
          toast.error(message);
          return;
        }

        toast.success(result.message || "Employees imported.");
        reset();
        setOpen(false);
        router.refresh();
      } finally {
        commitLock.current = false;
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="font-medium">
          <Upload className="mr-1.5 h-4 w-4" />
          Import CSV
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[720px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import employees</DialogTitle>
          <DialogDescription>
            Preview a CSV file, then import every valid row in one step.
          </DialogDescription>
        </DialogHeader>

        {!preview ? (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="employee-csv" className="text-xs font-semibold text-foreground">
                CSV file
              </label>
              <Input
                key={inputKey}
                id="employee-csv"
                type="file"
                accept=".csv,text/csv"
                disabled={isBusy}
                onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
              />
              <p className="text-[11px] text-muted-foreground">
                Accepted file type: .csv, up to 1 MB and 500 rows. Headers must match exactly:
                employee_number, first_name, last_name, email, phone, job_title, department,
                manager, employment_type, employment_status, start_date.
              </p>
              {file && (
                <p className="text-xs text-foreground">
                  {file.name} ({formatFileSize(file.size)})
                </p>
              )}
            </div>
            {formError && <p className="text-[11px] text-destructive">{formError}</p>}
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium text-foreground">{preview.fileName}</p>
              <p className="text-[11px] text-muted-foreground">
                {file ? formatFileSize(file.size) : "CSV file"}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <SummaryStat label="Total rows" value={preview.totalRows} />
              <SummaryStat label="Valid rows" value={preview.validRows} />
              <SummaryStat label="Invalid rows" value={preview.invalidRows} />
            </div>

            {preview.errors.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Fix every error below before importing. No employees will be imported while any
                  row is invalid.
                </p>
                <div className="max-h-60 overflow-auto rounded-xl border">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50 text-xs">
                        <TableHead className="w-[80px]">Row</TableHead>
                        <TableHead className="w-[160px]">Field</TableHead>
                        <TableHead>Error</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {preview.errors.map((error, index) => (
                        <TableRow key={`${error.rowNumber}-${error.field}-${index}`} className="text-xs">
                          <TableCell className="font-mono">{error.rowNumber}</TableCell>
                          <TableCell className="font-mono">{error.field}</TableCell>
                          <TableCell>{error.message}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Every row is valid. Commit will add these employees in one step.
              </p>
            )}

            {formError && <p className="text-[11px] text-destructive">{formError}</p>}
            {isCommitting && (
              <p className="text-xs text-muted-foreground">Importing employees...</p>
            )}
          </div>
        )}

        <DialogFooter>
          {preview ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPreview(null);
                setFormError(null);
              }}
              disabled={isBusy}
            >
              Choose another file
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={isBusy}
            >
              Cancel
            </Button>
          )}

          {!preview ? (
            <Button type="button" onClick={handlePreview} disabled={!file || isBusy}>
              {isPreviewing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Preview
            </Button>
          ) : (
            <Button type="button" onClick={handleCommit} disabled={!canCommit}>
              {isCommitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Commit
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SummaryStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border bg-muted/30 px-3 py-2 text-center">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold text-foreground">{value}</div>
    </div>
  );
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
