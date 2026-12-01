import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendEmail } from "@/lib/mailer";
import { buildConfirmationEmail } from "@/lib/email";
import { isSlotAvailable } from "@/lib/availability";
import { clinicTimeToUtc, DATE_RE, TIME_RE } from "@/lib/timezone";
import { EXPIRED_RESPONSE, isManageLinkExpired } from "@/lib/manageLink";

export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  try {
    const { date, time } = await req.json();
    if (!date || !time) {
      return NextResponse.json({ error: "date and time are required" }, { status: 400 });
    }
    if (!DATE_RE.test(date) || !TIME_RE.test(time)) {
      return NextResponse.json({ error: "Invalid date or time" }, { status: 400 });
    }

    const { data: booking, error: fetchError } = await supabaseAdmin
      .from("bookings")
      .select("id, status, scheduled_at, session_type, format, meeting_link, locale, patients(name, email)")
      .eq("cancel_token", params.token)
      .maybeSingle();

    if (fetchError || !booking) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (isManageLinkExpired(booking.scheduled_at)) {
      return NextResponse.json(EXPIRED_RESPONSE, { status: 410 });
    }

    if (booking.status === "cancelled") {
      return NextResponse.json({ error: "This booking was already cancelled" }, { status: 400 });
    }

    if (new Date(booking.scheduled_at) < new Date()) {
      return NextResponse.json({ error: "Cannot reschedule a past session" }, { status: 400 });
    }

    if (!(await isSlotAvailable(date, time, { ignoreBookingId: booking.id }))) {
      return NextResponse.json({ error: "SLOT_TAKEN" }, { status: 409 });
    }

    // date/time are clinic time, converted to the real UTC instant for storage
    const newScheduledAt = clinicTimeToUtc(date, time).toISOString();

    const { error: updateError } = await supabaseAdmin
      .from("bookings")
      .update({
        scheduled_at: newScheduledAt,
        reminder_sent_at: null, // reset so the 24h reminder fires again for the new time
      })
      .eq("id", booking.id);

    if (updateError) {
      // Partial unique index violation — someone else already holds that slot
      if ((updateError as any).code === "23505") {
        return NextResponse.json({ error: "SLOT_TAKEN" }, { status: 409 });
      }
      throw updateError;
    }

    // Best-effort updated confirmation email
    try {
      const patient = Array.isArray(booking.patients) ? booking.patients[0] : booking.patients;
      if (patient?.email) {
        const locale = booking.locale === "en" ? "en" : "sq";
        const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? req.nextUrl.origin;
        const manageUrl = `${siteUrl}/${locale}/manage/${params.token}`;
        const { subject, html } = buildConfirmationEmail(locale, {
          name: patient.name,
          sessionType: booking.session_type,
          format: booking.format,
          scheduledAt: newScheduledAt,
          meetingLink: booking.meeting_link,
          manageUrl,
        });
        await sendEmail({
        to: patient.email,
          subject: `Updated: ${subject}`,
          html,
        });
      }
    } catch (err) {
      console.error("Reschedule confirmation email failed to send:", err);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Reschedule failed:", err);
    return NextResponse.json({ error: "Failed to reschedule" }, { status: 500 });
  }
}
