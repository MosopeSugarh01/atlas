"use client";

import { useState } from "react";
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
import { saveOnboardingTemplateAction } from "../actions/onboarding.actions";
import type { OnboardingTemplate, OnboardingTemplateItem } from "@/types/database.types";

type DraftItem = {
  title: string;
  description: string;
  item_type: "task" | "document";
  required: boolean;
};

const emptyItem = (): DraftItem => ({
  title: "",
  description: "",
  item_type: "task",
  required: true,
});

export function OnboardingTemplateForm({
  template,
  items,
  onSaved,
}: {
  template?: OnboardingTemplate | null;
  items?: OnboardingTemplateItem[];
  onSaved?: () => void;
}) {
  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [drafts, setDrafts] = useState<DraftItem[]>(
    items && items.length > 0
      ? items.map((item) => ({
          title: item.title,
          description: item.description ?? "",
          item_type: item.item_type,
          required: item.required,
        }))
      : [emptyItem()]
  );
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    const result = await saveOnboardingTemplateAction({
      template_id: template?.id,
      name,
      description,
      items: drafts,
    });
    setSaving(false);
    if (!result.success) {
      toast.error(result.message ?? "The template could not be saved.");
      return;
    }
    toast.success(result.message ?? "Template saved.");
    if (!template) {
      setName("");
      setDescription("");
      setDrafts([emptyItem()]);
    }
    onSaved?.();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="template-name">
          Template name
        </label>
        <Input
          id="template-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
        />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="template-description">
          Description
        </label>
        <Textarea
          id="template-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <div className="space-y-3">
        {drafts.map((item, index) => (
          <div key={index} className="space-y-2 rounded-lg border p-3">
            <Input
              aria-label={`Item ${index + 1} title`}
              placeholder="Checklist item"
              value={item.title}
              onChange={(event) =>
                setDrafts((current) =>
                  current.map((draft, draftIndex) =>
                    draftIndex === index ? { ...draft, title: event.target.value } : draft
                  )
                )
              }
              required
            />
            <Textarea
              aria-label={`Item ${index + 1} description`}
              placeholder="Instructions"
              value={item.description}
              onChange={(event) =>
                setDrafts((current) =>
                  current.map((draft, draftIndex) =>
                    draftIndex === index ? { ...draft, description: event.target.value } : draft
                  )
                )
              }
            />
            <div className="flex flex-wrap items-center gap-3">
              <Select
                value={item.item_type}
                onValueChange={(value: "task" | "document") =>
                  setDrafts((current) =>
                    current.map((draft, draftIndex) =>
                      draftIndex === index ? { ...draft, item_type: value } : draft
                    )
                  )
                }
              >
                <SelectTrigger className="w-40" aria-label={`Item ${index + 1} type`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="task">Task</SelectItem>
                  <SelectItem value="document">Document</SelectItem>
                </SelectContent>
              </Select>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={item.required}
                  onCheckedChange={(checked) =>
                    setDrafts((current) =>
                      current.map((draft, draftIndex) =>
                        draftIndex === index ? { ...draft, required: checked === true } : draft
                      )
                    )
                  }
                />
                Required
              </label>
              {drafts.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setDrafts((current) => current.filter((_, draftIndex) => draftIndex !== index))}
                >
                  Remove
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={() => setDrafts((current) => [...current, emptyItem()])}>
          Add item
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving..." : template ? "Save template" : "Create template"}
        </Button>
      </div>
    </form>
  );
}
