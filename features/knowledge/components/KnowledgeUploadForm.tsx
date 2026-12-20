"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Department, KnowledgeAccessLevel } from "@/types/database.types";
import { KNOWLEDGE_ROLE_OPTIONS } from "../access";
import { uploadKnowledgeDocumentAction } from "../actions/knowledge.actions";

export function KnowledgeUploadForm({ departments }: { departments: Department[] }) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Policy");
  const [accessLevel, setAccessLevel] = useState<KnowledgeAccessLevel>("organization");
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ?? "");
  const [roles, setRoles] = useState<string[]>(["employee"]);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      toast.error("Choose a file to upload.");
      return;
    }

    const formData = new FormData();
    formData.set("title", title);
    formData.set("category", category);
    formData.set("access_level", accessLevel);
    formData.set("department_id", accessLevel === "department" ? departmentId : "");
    roles.forEach((role) => formData.append("allowed_roles", role));
    formData.set("file", file);

    setSaving(true);
    const result = await uploadKnowledgeDocumentAction(formData);
    setSaving(false);
    if (!result.success) {
      toast.error(result.message ?? "The document could not be uploaded.");
      return;
    }

    toast.success(result.message ?? "Document uploaded.");
    setTitle("");
    setCategory("Policy");
    setAccessLevel("organization");
    if (fileInputRef.current) fileInputRef.current.value = "";
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <label className="space-y-1 text-sm block">
        <span>Title</span>
        <Input value={title} onChange={(event) => setTitle(event.target.value)} required />
      </label>
      <label className="space-y-1 text-sm block">
        <span>Category</span>
        <Input value={category} onChange={(event) => setCategory(event.target.value)} required />
      </label>
      <label className="space-y-1 text-sm block">
        <span>Access</span>
        <Select value={accessLevel} onValueChange={(value) => setAccessLevel(value as KnowledgeAccessLevel)}>
          <SelectTrigger>
            <SelectValue placeholder="Choose access" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="organization">Everyone</SelectItem>
            <SelectItem value="department">One department</SelectItem>
            <SelectItem value="role">Selected roles</SelectItem>
            <SelectItem value="hr">HR only</SelectItem>
          </SelectContent>
        </Select>
      </label>
      {accessLevel === "department" && (
        <label className="space-y-1 text-sm block">
          <span>Department</span>
          <Select value={departmentId} onValueChange={setDepartmentId}>
            <SelectTrigger>
              <SelectValue placeholder="Choose a department" />
            </SelectTrigger>
            <SelectContent>
              {departments.map((department) => (
                <SelectItem key={department.id} value={department.id}>
                  {department.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      )}
      {accessLevel === "role" && (
        <fieldset className="space-y-2">
          <legend className="text-sm">Roles</legend>
          {KNOWLEDGE_ROLE_OPTIONS.map((option) => (
            <label key={option.value} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={roles.includes(option.value)}
                onChange={(event) => {
                  setRoles((current) =>
                    event.target.checked
                      ? [...current, option.value]
                      : current.filter((role) => role !== option.value)
                  );
                }}
              />
              {option.label}
            </label>
          ))}
        </fieldset>
      )}
      <label className="space-y-1 text-sm block">
        <span>File</span>
        <Input ref={fileInputRef} type="file" accept=".pdf,.doc,.docx,.txt,.md" required />
      </label>
      <Button type="submit" disabled={saving}>
        Upload document
      </Button>
    </form>
  );
}
