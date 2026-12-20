"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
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
import { submitHrRequestAction, uploadHrRequestAttachmentAction } from "../actions/request.actions";
import type { HrRequestCategory } from "@/types/database.types";

export function HrRequestForm({ categories }: { categories: HrRequestCategory[] }) {
  const router = useRouter();
  const active = categories.filter((category) => category.status === "active");
  const [categoryId, setCategoryId] = useState(active[0]?.id ?? "");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    const result = await submitHrRequestAction({
      category_id: categoryId,
      subject,
      description,
    });
    if (!result.success || !result.data?.id) {
      setSaving(false);
      toast.error(result.message ?? "The HR request could not be submitted.");
      return;
    }

    if (file) {
      const formData = new FormData();
      formData.set("request_id", result.data.id);
      formData.set("file", file);
      const upload = await uploadHrRequestAttachmentAction(formData);
      if (!upload.success) {
        setSaving(false);
        toast.error(upload.message ?? "The request was saved, but the attachment failed.");
        router.refresh();
        return;
      }
    }

    setSaving(false);
    toast.success("HR request submitted.");
    setSubject("");
    setDescription("");
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    router.refresh();
  }

  if (active.length === 0) {
    return <p className="text-sm text-muted-foreground">No request categories are available yet.</p>;
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <label className="space-y-1 text-sm block">
        <span>Category</span>
        <Select value={categoryId} onValueChange={setCategoryId}>
          <SelectTrigger>
            <SelectValue placeholder="Choose a category" />
          </SelectTrigger>
          <SelectContent>
            {active.map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <label className="space-y-1 text-sm block">
        <span>Subject</span>
        <Input value={subject} onChange={(event) => setSubject(event.target.value)} required />
      </label>
      <label className="space-y-1 text-sm block">
        <span>Description</span>
        <Textarea value={description} onChange={(event) => setDescription(event.target.value)} required />
      </label>
      <label className="space-y-1 text-sm block">
        <span>Attachment</span>
        <Input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </label>
      <Button type="submit" disabled={saving}>
        Submit request
      </Button>
    </form>
  );
}
