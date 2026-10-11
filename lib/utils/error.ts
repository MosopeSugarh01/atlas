/**
 * Atlas Centralized Error Sanitization & Handling
 * Ensures internal SQL, secrets, and system traces are never exposed to clients.
 */

export class AppError extends Error {
  public statusCode: number;
  public userMessage: string;

  constructor(userMessage: string, statusCode = 400, internalDetails?: unknown) {
    super(userMessage);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.userMessage = userMessage;

    if (internalDetails && process.env.NODE_ENV !== "production") {
      console.error("[Internal Error Details]:", internalDetails);
    }
  }
}

/** Next.js redirect() throws; action try/catch blocks must let it propagate. */
export function rethrowIfRedirect(error: unknown): void {
  if (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  ) {
    throw error;
  }
}

export function sanitizeErrorMessage(error: unknown): string {
  if (error instanceof AppError) {
    return error.userMessage;
  }

  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    
    // Auth specific error mapping
    if (msg.includes("invalid login credentials") || msg.includes("invalid_grant")) {
      return "We couldn't sign you in. Please check your email and password.";
    }
    if (msg.includes("email not confirmed")) {
      return "Please verify your email address before signing in.";
    }
    if (msg.includes("user already registered") || msg.includes("unique constraint")) {
      return "An account with this email address already exists.";
    }
    if (msg.includes("permission") || msg.includes("forbidden") || msg.includes("unauthorized")) {
      return "You don't have permission to perform this action.";
    }
    if (msg.includes("rate limit") || msg.includes("too many requests")) {
      return "Too many attempts. Please wait a few moments and try again.";
    }
  }

  return "Something went wrong. Please try again or contact support.";
}
