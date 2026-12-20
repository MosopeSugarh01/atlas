import { createAdminClient } from "@/lib/supabase/admin";

type PendingEmail = {
  id: string;
  title: string;
  body: string;
  href: string | null;
  recipient_profile_id: string;
};

function appUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

function fromAddress() {
  return process.env.RESEND_FROM_EMAIL || "Atlas <noreply@atlas.local>";
}

export async function sendResendEmail(input: {
  to: string;
  subject: string;
  text: string;
}): Promise<"sent" | "skipped" | "failed"> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return "skipped";

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress(),
        to: [input.to],
        subject: input.subject,
        text: input.text,
      }),
    });
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

export async function deliverPendingNotificationEmails(): Promise<void> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("notifications")
    .select("id, title, body, href, recipient_profile_id")
    .eq("email_status", "pending")
    .order("created_at", { ascending: true })
    .limit(50);

  if (error || !data?.length) return;

  const pending = data as PendingEmail[];
  const profileIds = Array.from(new Set(pending.map((row) => row.recipient_profile_id)));
  const { data: profiles } = await admin.from("profiles").select("id, email").in("id", profileIds);
  const emailById = new Map(
    ((profiles as { id: string; email: string }[] | null) ?? []).map((profile) => [profile.id, profile.email])
  );

  for (const notification of pending) {
    const to = emailById.get(notification.recipient_profile_id);
    if (!to) {
      await admin.from("notifications").update({ email_status: "failed" }).eq("id", notification.id);
      continue;
    }

    const link = notification.href ? `${appUrl()}${notification.href}` : appUrl();
    const status = await sendResendEmail({
      to,
      subject: notification.title,
      text: `${notification.body}\n\nOpen Atlas: ${link}`,
    });

    await admin.from("notifications").update({ email_status: status }).eq("id", notification.id);
  }
}
