"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AnnouncementAudience, AnnouncementPriority, Department } from "@/types/database.types";
import { ANNOUNCEMENT_ROLE_OPTIONS } from "../access";
import { publishAnnouncementAction, saveAnnouncementAction } from "../actions/announcement.actions";

export function AnnouncementComposer({ departments }: { departments: Department[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audienceType, setAudienceType] = useState<AnnouncementAudience>("organization");
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ?? "");
  const [roles, setRoles] = useState<string[]>(["employee"]);
  const [priority, setPriority] = useState<AnnouncementPriority>("normal");
  const [publishAt, setPublishAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [saving, setSaving] = useState(false);

  function toggleRole(role: string, checked: boolean) {
    setRoles((current) => (checked ? Array.from(new Set([...current, role])) : current.filter((item) => item !== role)));
  }

  async function saveDraft() {
    setSaving(true);
    const result = await saveAnnouncementAction({
      title,
      body,
      audience_type: audienceType,
      department_id: audienceType === "department" ? departmentId : "",
      allowed_roles: audienceType === "role" ? roles : [],
      priority,
      expires_at: expiresAt,
    });
    setSaving(false);
    if (!result.success || !result.data?.id) {
      toast.error(result.message ?? "The announcement could not be saved.");
      return null;
    }
    return result.data.id;
  }

  function resetForm() {
    setTitle("");
    setBody("");
    setAudienceType("organization");
    setDepartmentId(departments[0]?.id ?? "");
    setRoles(["employee"]);
    setPriority("normal");
    setPublishAt("");
    setExpiresAt("");
  }

  async function onSaveDraft(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = await saveDraft();
    if (!id) return;
    toast.success("Announcement saved as a draft.");
    resetForm();
    router.refresh();
  }

  async function onPublish() {
    const id = await saveDraft();
    if (!id) return;
    setSaving(true);
    const result = await publishAnnouncementAction({
      announcement_id: id,
      publish_at: publishAt,
    });
    setSaving(false);
    if (!result.success) {
      toast.error(result.message ?? "The announcement could not be published.");
      return;
    }
    toast.success(result.message ?? "Announcement published.");
    resetForm();
    router.refresh();
  }

  return (
    <form className="space-y-4" onSubmit={onSaveDraft}>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="announcement-title" className="text-sm font-medium">
            Title
          </label>
          <Input
            id="announcement-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Priority</label>
          <Select value={priority} onValueChange={(value) => setPriority(value as AnnouncementPriority)}>
            <SelectTrigger aria-label="Priority">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="critical">Critical</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="announcement-body" className="text-sm font-medium">
          Message
        </label>
        <Textarea
          id="announcement-body"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={5}
          required
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Audience</label>
          <Select value={audienceType} onValueChange={(value) => setAudienceType(value as AnnouncementAudience)}>
            <SelectTrigger aria-label="Audience">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="organization">Company-wide</SelectItem>
              <SelectItem value="department">Department</SelectItem>
              <SelectItem value="role">Role</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {audienceType === "department" && (
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Department</label>
            <Select value={departmentId} onValueChange={setDepartmentId}>
              <SelectTrigger aria-label="Department">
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
          </div>
        )}
      </div>

      {audienceType === "role" && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Roles</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {ANNOUNCEMENT_ROLE_OPTIONS.map((option) => (
              <label key={option.value} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={roles.includes(option.value)}
                  onCheckedChange={(checked) => toggleRole(option.value, checked === true)}
                />
                {option.label}
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="announcement-publish-at" className="text-sm font-medium">
            Schedule for later
          </label>
          <Input
            id="announcement-publish-at"
            type="datetime-local"
            value={publishAt}
            onChange={(event) => setPublishAt(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="announcement-expires-at" className="text-sm font-medium">
            Expires
          </label>
          <Input
            id="announcement-expires-at"
            type="datetime-local"
            value={expiresAt}
            onChange={(event) => setExpiresAt(event.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" disabled={saving}>
          Save draft
        </Button>
        <Button type="button" onClick={onPublish} disabled={saving}>
          {publishAt ? "Schedule announcement" : "Publish announcement"}
        </Button>
      </div>
    </form>
  );
}
