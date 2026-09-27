import { ForgotPasswordForm } from "@/features/auth/components/ForgotPasswordForm";

export default function ForgotPasswordPage() {
  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-bold tracking-tight text-foreground">
          Reset your password
        </h1>
        <p className="text-xs text-muted-foreground">
          Enter your registered email address to receive reset instructions
        </p>
      </div>

      <ForgotPasswordForm />
    </div>
  );
}
