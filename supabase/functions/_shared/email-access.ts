export type TransactionalEmailType =
  | "application_confirmation"
  | "application_status"
  | "enquiry_confirmation"
  | "admin_alert";

export interface EmailAccessContext {
  internal: boolean;
  testMode: boolean;
}

export interface EmailRecipientContext extends EmailAccessContext {
  callerEmail?: string | null;
  applicationRecipient?: string | null;
  requestedRecipient?: string | null;
}

const ADMIN_EMAIL = "uzairconsultancy@gmail.com";

export function canDispatchEmail(
  type: TransactionalEmailType,
  context: EmailAccessContext,
): boolean {
  return context.internal || context.testMode || type === "application_status";
}

export function resolveEmailRecipient(
  type: TransactionalEmailType,
  context: EmailRecipientContext,
): string | null {
  if (context.testMode) return context.callerEmail?.trim() || null;
  if (type === "admin_alert") return ADMIN_EMAIL;
  if (type === "enquiry_confirmation") {
    return context.internal ? context.requestedRecipient?.trim() || null : null;
  }
  return context.applicationRecipient?.trim() || null;
}