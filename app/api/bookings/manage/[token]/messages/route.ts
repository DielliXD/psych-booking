import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendEmail } from "@/lib/mailer";
import { buildNewMessageEmail } from "@/lib/email";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { EXPIRED_RESPONSE, isManageLinkExpired } from "@/lib/manageLink";

const PSYCHOLOGIST_ID = process.env.NEXT_PUBLIC_PSYCHOLOGIST_ID ?? "";

// Limits for patient messages. Without them anyone holding a booking link
// could fill the database and flood her inbox (every message emails her).
const MAX_MESSAGE_LENGTH = 2000; // same as maxLength on the input in manage/[token]/page.tsx
const HOUR = 60 * 60 * 1000;
const MAX_PER_BOOKING_PER_HOUR = 30;
const MAX_PER_IP_PER_HOUR = 60;
const NOTIFY_EVERY_MS = 15 * 60 * 1000; // at most one "new message" email per booking per 15 min
// Messages stay open a little after the start time, so a chat session can
// still be finished. The page hides the thread once the session has started.
const OPEN_AFTER_START_MS = 24 * HOUR;

async function getBooking(token: string) {
  const { data } = await supabaseAdmin
    .from("bookings")
    .select("id, format, status, scheduled_at, locale, patients(name, email)")
    .eq("cancel_token", token)
    .maybeSingle();
  return data;
}

export async function GET(req: NextRequest, { params }: { params: { token: string } }) {
  const booking = await getBooking(params.token);
  if (!booking) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (isManageLinkExpired(booking.scheduled_at)) return NextResponse.json(EXPIRED_RESPONSE, { status: 410 });

  const { data: messages, error } = await supabaseAdmin
    .from("messages")
    .select("id, sender, content, sent_at")
    .eq("booking_id", booking.id)
    .order("sent_at", { ascending: true });

  if (error) return NextResponse.json({ error: "Failed to load messages" }, { status: 500 });
  return NextResponse.json({ messages: messages ?? [] });
}

export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  const booking = await getBooking(params.token);
  if (!booking) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (isManageLinkExpired(booking.scheduled_at)) return NextResponse.json(EXPIRED_RESPONSE, { status: 410 });

  // Same rules as the page: only chat / message sessions, not cancelled, not long over.
  const closed =
    !["chat", "async"].includes(booking.format) ||
    booking.status === "cancelled" ||
    Date.now() > new Date(booking.scheduled_at).getTime() + OPEN_AFTER_START_MS;
  if (closed) return NextResponse.json({ error: "CLOSED" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!content) return NextResponse.json({ error: "content is required" }, { status: 400 });
  if (content.length > MAX_MESSAGE_LENGTH) return NextResponse.json({ error: "TOO_LONG" }, { status: 400 });

  if (
    !(await rateLimit(`msg-booking:${booking.id}`, MAX_PER_BOOKING_PER_HOUR, HOUR)) ||
    !(await rateLimit(`msg-ip:${clientIp(req.headers)}`, MAX_PER_IP_PER_HOUR, HOUR))
  ) {
    return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });
  }

  const { error } = await supabaseAdmin.from("messages").insert({ booking_id: booking.id, sender: "patient", content });
  if (error) return NextResponse.json({ error: "Failed to send message" }, { status: 500 });

  // Notify the psychologist — best-effort, and at most once per booking per
  // 15 minutes, so a burst of short messages is one email, not ten.
  try {
    if (await rateLimit(`msg-notify:${booking.id}`, 1, NOTIFY_EVERY_MS)) {
      const { data: psychologist } = await supabaseAdmin
        .from("psychologists")
        .select("notification_email")
        .eq("id", PSYCHOLOGIST_ID)
        .maybeSingle();

      if (psychologist?.notification_email) {
        const patient = Array.isArray(booking.patients) ? booking.patients[0] : booking.patients;
        const locale = booking.locale === "en" ? "en" : "sq";
        const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? req.nextUrl.origin;
        // No message text in the email (health data) — see buildNewMessageEmail.
        const { subject, html } = buildNewMessageEmail(locale, {
          link: `${siteUrl}/admin/bookings`,
          isForAdmin: true,
          patientName: patient?.name,
        });
        await sendEmail({ to: psychologist.notification_email, subject, html });
      }
    }
  } catch (err) {
    console.error("New-message notification to admin failed:", err);
  }

  return NextResponse.json({ ok: true });
}
