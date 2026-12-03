import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendEmail } from "@/lib/mailer";
import { buildNewMessageEmail } from "@/lib/email";
import { requireAdmin } from "@/lib/requireAdmin";

// Admin only: emails the patient that the therapist replied. Without the check,
// anyone could send an email that looks like it came from their therapist.
export async function POST(req: NextRequest) {
  if (!(await requireAdmin(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { bookingId } = await req.json();
    if (!bookingId) {
      return NextResponse.json({ error: "bookingId is required" }, { status: 400 });
    }

    const { data: booking } = await supabaseAdmin
      .from("bookings")
      .select("cancel_token, locale, patients(name, email)")
      .eq("id", bookingId)
      .maybeSingle();

    if (!booking) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const patient = Array.isArray(booking.patients) ? booking.patients[0] : booking.patients;
    if (!patient?.email) return NextResponse.json({ ok: true }); // nothing to send to

    const locale = booking.locale === "en" ? "en" : "sq";
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? req.nextUrl.origin;
    const { subject, html } = buildNewMessageEmail(locale, {
      recipientName: patient.name,
      link: `${siteUrl}/${locale}/manage/${booking.cancel_token}`,
      isForAdmin: false,
    });

    await sendEmail({
        to: patient.email,
      subject,
      html,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("New-message notification to patient failed:", err);
    return NextResponse.json({ error: "Failed to notify patient" }, { status: 500 });
  }
}
