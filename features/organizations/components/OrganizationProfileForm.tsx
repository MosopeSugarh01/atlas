"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Organization } from "@/types/database.types";
import { updateOrganizationAction } from "../actions/organization.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Building2, Globe, Clock, Shield, Loader2, Save } from "lucide-react";

interface OrganizationProfileFormProps {
  organization: Organization;
  canEdit: boolean;
}

export function OrganizationProfileForm({
  organization,
  canEdit,
}: OrganizationProfileFormProps) {
  const [isPending, startTransition] = useTransition();
  const [formData, setFormData] = useState({
    name: organization.name || "",
    industry: organization.industry || "",
    country: organization.country || "",
    timezone: organization.timezone || "Africa/Lagos",
    logo_url: organization.logo_url || "",
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});

    startTransition(async () => {
      const result = await updateOrganizationAction(formData);
      if (!result.success) {
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        toast.error(result.message || "Failed to update organization.");
      } else {
        toast.success(result.message || "Organization updated successfully.");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid gap-6 md:grid-cols-2">
        {/* General Profile */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center space-x-2">
              <Building2 className="h-4 w-4 text-primary" />
              <span>Company Information</span>
            </CardTitle>
            <CardDescription>
              Basic identity and general details for your organization.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="name" className="text-xs font-semibold text-foreground">
                Organization Name <span className="text-destructive">*</span>
              </label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                disabled={!canEdit || isPending}
                placeholder="e.g. Acme Corporation"
                className={fieldErrors.name ? "border-destructive" : ""}
              />
              {fieldErrors.name && (
                <p className="text-[11px] text-destructive">{fieldErrors.name}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="industry" className="text-xs font-semibold text-foreground">
                Industry
              </label>
              <Input
                id="industry"
                value={formData.industry}
                onChange={(e) => setFormData({ ...formData, industry: e.target.value })}
                disabled={!canEdit || isPending}
                placeholder="e.g. Technology, Finance, Healthcare"
                className={fieldErrors.industry ? "border-destructive" : ""}
              />
              {fieldErrors.industry && (
                <p className="text-[11px] text-destructive">{fieldErrors.industry}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="country" className="text-xs font-semibold text-foreground">
                Operating Country
              </label>
              <Input
                id="country"
                value={formData.country}
                onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                disabled={!canEdit || isPending}
                placeholder="e.g. Nigeria, United Kingdom, United States"
                className={fieldErrors.country ? "border-destructive" : ""}
              />
              {fieldErrors.country && (
                <p className="text-[11px] text-destructive">{fieldErrors.country}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="logo_url" className="text-xs font-semibold text-foreground">
                Logo URL
              </label>
              <Input
                id="logo_url"
                value={formData.logo_url}
                onChange={(e) => setFormData({ ...formData, logo_url: e.target.value })}
                disabled={!canEdit || isPending}
                placeholder="https://example.com/logo.png"
                className={fieldErrors.logo_url ? "border-destructive" : ""}
              />
              {fieldErrors.logo_url && (
                <p className="text-[11px] text-destructive">{fieldErrors.logo_url}</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Regional & System Parameters */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center space-x-2">
              <Globe className="h-4 w-4 text-primary" />
              <span>Localization & Workspace Info</span>
            </CardTitle>
            <CardDescription>
              Workspace parameters and regional timezone settings.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="timezone" className="text-xs font-semibold text-foreground">
                Primary Timezone <span className="text-destructive">*</span>
              </label>
              <Input
                id="timezone"
                value={formData.timezone}
                onChange={(e) => setFormData({ ...formData, timezone: e.target.value })}
                disabled={!canEdit || isPending}
                placeholder="e.g. Africa/Lagos, Europe/London, America/New_York"
                className={fieldErrors.timezone ? "border-destructive" : ""}
              />
              {fieldErrors.timezone && (
                <p className="text-[11px] text-destructive">{fieldErrors.timezone}</p>
              )}
            </div>

            <div className="space-y-1 pt-2">
              <span className="text-xs font-semibold text-foreground">Workspace Identifier</span>
              <div className="flex items-center space-x-2">
                <Input
                  value={`@${organization.slug}`}
                  disabled
                  className="bg-muted text-muted-foreground font-mono text-xs cursor-not-allowed"
                />
              </div>
              <p className="text-[10px] text-muted-foreground">
                Workspace slug cannot be changed after registration.
              </p>
            </div>

            <div className="space-y-2 pt-2 border-t">
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Account Status</span>
                <Badge variant="success" className="text-[10px] uppercase">
                  {organization.status}
                </Badge>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Member Since</span>
                <span className="text-foreground font-medium">
                  {new Date(organization.created_at).toLocaleDateString()}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {canEdit && (
        <div className="flex justify-end">
          <Button type="submit" disabled={isPending} className="font-medium">
            {isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving Changes...
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" />
                Save Organization Settings
              </>
            )}
          </Button>
        </div>
      )}
    </form>
  );
}
