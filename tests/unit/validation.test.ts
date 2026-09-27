import { describe, it, expect } from "vitest";
import {
  signUpSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "@/lib/validation/auth.schema";

describe("Validation Schemas", () => {
  describe("loginSchema", () => {
    it("should accept valid credentials", () => {
      const valid = { email: "user@atlas.hr", password: "Password123" };
      const result = loginSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it("should reject invalid email format", () => {
      const invalid = { email: "not-an-email", password: "Password123" };
      const result = loginSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it("should reject short password", () => {
      const invalid = { email: "user@atlas.hr", password: "123" };
      const result = loginSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });
  });

  describe("signUpSchema", () => {
    it("should accept valid sign up data", () => {
      const valid = {
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada@analytical.io",
        organizationName: "Analytical Engines Ltd",
        password: "SecurePassword1!",
        confirmPassword: "SecurePassword1!",
      };
      const result = signUpSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it("should reject when passwords do not match", () => {
      const invalid = {
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada@analytical.io",
        organizationName: "Analytical Engines Ltd",
        password: "SecurePassword1!",
        confirmPassword: "DifferentPassword2@",
      };
      const result = signUpSchema.safeParse(invalid);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.errors[0].message).toBe("Passwords do not match");
      }
    });

    it("should reject passwords lacking uppercase or numbers", () => {
      const invalid = {
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada@analytical.io",
        organizationName: "Analytical Engines Ltd",
        password: "onlylowercasepassword",
        confirmPassword: "onlylowercasepassword",
      };
      const result = signUpSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });
  });

  describe("forgotPasswordSchema", () => {
    it("should validate work email", () => {
      expect(forgotPasswordSchema.safeParse({ email: "hr@company.com" }).success).toBe(true);
      expect(forgotPasswordSchema.safeParse({ email: "invalid-email" }).success).toBe(false);
    });
  });

  describe("resetPasswordSchema", () => {
    it("should require matching valid passwords", () => {
      expect(
        resetPasswordSchema.safeParse({
          password: "NewPassword123",
          confirmPassword: "NewPassword123",
        }).success
      ).toBe(true);

      expect(
        resetPasswordSchema.safeParse({
          password: "NewPassword123",
          confirmPassword: "MismatchPassword456",
        }).success
      ).toBe(false);
    });
  });
});
