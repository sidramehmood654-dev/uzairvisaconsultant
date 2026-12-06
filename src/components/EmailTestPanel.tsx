import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

const TESTS = [
  {
    type: "application_confirmation",
    label: "Application confirmation",
    data: {
      id: "test1234-0000-0000-0000-000000000000",
      full_name: "Sidra Mehmood",
      destination_country: "Italy",
      visa_type: "Study Visa",
      travel_date: "2026-11-20",
    },
  },
  {
    type: "application_status",
    label: "Application status update",
    data: {
      id: "test1234-0000-0000-0000-000000000000",
      full_name: "Sidra Mehmood",
      destination_country: "Italy",
      visa_type: "Study Visa",
      status: "under_review",
    },
  },
  {
    type: "enquiry_confirmation",
    label: "Enquiry confirmation",
    data: {
      name: "Sidra Mehmood",
      country: "Portugal",
      visa_type: "Work Visa",
      message: "I would like to know the document requirements.",
    },
  },
  {
    type: "admin_alert",
    label: "Admin alert template",
    data: {
      kind: "application",
      id: "test1234-0000-0000-0000-000000000000",
      full_name: "Sidra Mehmood",
      email: "sidra@example.com",
      destination_country: "Greece",
      visa_type: "Tourist Visa",
      travel_date: "2026-12-01",
      passport_number: "AB1234567",
    },
  },
] as const;

const EmailTestPanel = () => {
  const [busy, setBusy] = useState<string | null>(null);

  const send = async (type: string, data: Record<string, unknown>) => {
    setBusy(type);
    try {
      const { error } = await supabase.functions.invoke("send-email", {
        body: { type, test: true, data },
      });
      if (error) throw error;
      toast.success("Test sent to your signed-in email address", { description: type });
    } catch (e: any) {
      toast.error("Send failed", { description: e?.message ?? "Unknown error" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="text-lg">Email Tests</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {TESTS.map((t) => (
            <Button
              key={t.type}
              variant="outline"
              disabled={busy !== null}
              onClick={() => send(t.type, t.data as Record<string, unknown>)}
              className="justify-start h-auto py-3 text-left whitespace-normal"
            >
              {busy === t.type ? "Sending…" : t.label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Test sends use sample data and are delivered only to the signed-in administrator’s email address.
        </p>
      </CardContent>
    </Card>
  );
};

export default EmailTestPanel;
