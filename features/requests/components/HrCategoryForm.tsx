"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { archiveHrRequestCategoryAction, saveHrRequestCategoryAction } from "../actions/request.actions";
import type { HrRequestCategory } from "@/types/database.types";

export function HrCategoryForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    const result = await saveHrRequestCategoryAction({ name });
    setSaving(false);
    if (!result.success) {
      toast.error(result.message ?? "The category could not be saved.");
      return;
    }
    toast.success(result.message ?? "Category saved.");
    setName("");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex gap-2">
      <Input
        placeholder="New category"
        value={name}
        onChange={(event) => setName(event.target.value)}
        required
      />
      <Button type="submit" disabled={saving}>
        Add category
      </Button>
    </form>
  );
}

export function ArchiveHrCategoryButton({ category }: { category: HrRequestCategory }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function archive() {
    setSaving(true);
    const result = await archiveHrRequestCategoryAction({ category_id: category.id });
    setSaving(false);
    if (!result.success) toast.error(result.message ?? "The category could not be archived.");
    else {
      toast.success(result.message ?? "Category archived.");
      router.refresh();
    }
  }

  return (
    <Button size="sm" variant="outline" disabled={saving} onClick={archive}>
      Archive
    </Button>
  );
}
