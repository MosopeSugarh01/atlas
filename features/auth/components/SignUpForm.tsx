"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Building2, Lock, Mail, User, ArrowRight, AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { signUpWithOrganization } from "@/features/auth/actions/auth.actions";

export function SignUpForm() {
  const router = useRouter();

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    organizationName: "",
    password: "",
    confirmPassword: "",
  });

  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
    if (fieldErrors[e.target.name]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[e.target.name];
        return next;
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setLoading(true);

    try {
      const result = await signUpWithOrganization(formData);
      if (!result.success) {
        setError(result.message || "Failed to create account. Please check the fields.");
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        setLoading(false);
      } else {
        setSuccessMessage("Account and organization successfully created! Redirecting...");
        setTimeout(() => {
          router.push("/dashboard");
          router.refresh();
        }, 1500);
      }
    } catch (err) {
      setError("An unexpected error occurred. Please try again.");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      {error && (
        <Alert variant="destructive" className="py-2.5">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      )}

      {successMessage && (
        <Alert variant="success" className="py-2.5">
          <AlertDescription className="text-xs">{successMessage}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-xs font-semibold text-foreground" htmlFor="firstName">
            First Name
          </label>
          <div className="relative">
            <User className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              id="firstName"
              name="firstName"
              placeholder="Amara"
              value={formData.firstName}
              onChange={handleChange}
              className="pl-9 text-sm"
              required
              disabled={loading}
            />
          </div>
          {fieldErrors.firstName && (
            <p className="text-[11px] text-destructive">{fieldErrors.firstName}</p>
          )}
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-foreground" htmlFor="lastName">
            Last Name
          </label>
          <Input
            id="lastName"
            name="lastName"
            placeholder="Okonkwo"
            value={formData.lastName}
            onChange={handleChange}
            className="text-sm"
            required
            disabled={loading}
          />
          {fieldErrors.lastName && (
            <p className="text-[11px] text-destructive">{fieldErrors.lastName}</p>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-xs font-semibold text-foreground" htmlFor="organizationName">
          Organization / Company Name
        </label>
        <div className="relative">
          <Building2 className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            id="organizationName"
            name="organizationName"
            placeholder="Acme Technologies"
            value={formData.organizationName}
            onChange={handleChange}
            className="pl-9 text-sm"
            required
            disabled={loading}
          />
        </div>
        {fieldErrors.organizationName && (
          <p className="text-[11px] text-destructive">{fieldErrors.organizationName}</p>
        )}
      </div>

      <div className="space-y-1">
        <label className="text-xs font-semibold text-foreground" htmlFor="email">
          Work Email
        </label>
        <div className="relative">
          <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            id="email"
            name="email"
            type="email"
            placeholder="amara@acme.com"
            value={formData.email}
            onChange={handleChange}
            className="pl-9 text-sm"
            required
            disabled={loading}
          />
        </div>
        {fieldErrors.email && (
          <p className="text-[11px] text-destructive">{fieldErrors.email}</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-xs font-semibold text-foreground" htmlFor="password">
            Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              id="password"
              name="password"
              type="password"
              placeholder="••••••••"
              value={formData.password}
              onChange={handleChange}
              className="pl-9 text-sm"
              required
              disabled={loading}
            />
          </div>
          {fieldErrors.password && (
            <p className="text-[10px] text-destructive">{fieldErrors.password}</p>
          )}
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-foreground" htmlFor="confirmPassword">
            Confirm
          </label>
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            placeholder="••••••••"
            value={formData.confirmPassword}
            onChange={handleChange}
            className="text-sm"
            required
            disabled={loading}
          />
          {fieldErrors.confirmPassword && (
            <p className="text-[10px] text-destructive">{fieldErrors.confirmPassword}</p>
          )}
        </div>
      </div>

      <Button type="submit" className="w-full mt-3" disabled={loading}>
        {loading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Creating Organization...
          </>
        ) : (
          <>
            Create Organization & Admin Account
            <ArrowRight className="ml-2 h-4 w-4" />
          </>
        )}
      </Button>
    </form>
  );
}
