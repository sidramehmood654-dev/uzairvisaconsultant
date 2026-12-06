import { describe, expect, it } from "vitest";
import {
  getTrustedClientIp,
  isTrustedClientIp,
} from "../../supabase/functions/_shared/client-ip";
import {
  canDispatchEmail,
  resolveEmailRecipient,
} from "../../supabase/functions/_shared/email-access";
import { canManageApplicationStatus } from "./mcp/role-access";

describe("selected security access rules", () => {
  it("only allows assigned staff and admins to update application status", () => {
    expect(canManageApplicationStatus(["user"])).toBe(false);
    expect(canManageApplicationStatus(["staff"])).toBe(true);
    expect(canManageApplicationStatus(["admin"])).toBe(true);
  });

  it("does not let authenticated staff choose transactional email recipients", () => {
    expect(canDispatchEmail("application_status", { internal: false, testMode: false })).toBe(true);
    expect(canDispatchEmail("application_confirmation", { internal: false, testMode: false })).toBe(false);
    expect(canDispatchEmail("enquiry_confirmation", { internal: false, testMode: false })).toBe(false);
    expect(canDispatchEmail("admin_alert", { internal: false, testMode: false })).toBe(false);
  });

  it("resolves application email recipients from the saved account, not request input", () => {
    expect(resolveEmailRecipient("application_status", {
      internal: false,
      testMode: false,
      applicationRecipient: "client@example.com",
      requestedRecipient: "attacker@example.net",
    })).toBe("client@example.com");
  });

  it("routes every test email only to the signed-in staff address", () => {
    expect(resolveEmailRecipient("admin_alert", {
      internal: false,
      testMode: true,
      callerEmail: "staff@example.com",
      requestedRecipient: "attacker@example.net",
    })).toBe("staff@example.com");
  });

  it("keeps enquiry confirmations internal and admin alerts fixed", () => {
    expect(resolveEmailRecipient("enquiry_confirmation", {
      internal: false,
      testMode: false,
      requestedRecipient: "visitor@example.com",
    })).toBeNull();
    expect(resolveEmailRecipient("admin_alert", {
      internal: true,
      testMode: false,
      requestedRecipient: "attacker@example.net",
    })).toBe("uzairconsultancy@gmail.com");
  });

  it("uses the edge-provided client IP and ignores caller-controlled forwarding headers", () => {
    expect(getTrustedClientIp(new Headers({
      "cf-connecting-ip": "198.51.100.24",
      "x-forwarded-for": "203.0.113.99",
    }))).toBe("198.51.100.24");
    expect(getTrustedClientIp(new Headers({
      "x-forwarded-for": "203.0.113.99",
      "x-real-ip": "203.0.113.99",
    }))).toBe("unknown");
    expect(isTrustedClientIp("198.51.100.24")).toBe(true);
    expect(isTrustedClientIp("unknown")).toBe(false);
  });
});