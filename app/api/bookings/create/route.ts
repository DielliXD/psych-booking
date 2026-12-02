import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isSlotAvailable } from "@/lib/availability";
import { sendBookingConfirmation } from "@/lib/notifications";
import { clinicTimeToUtc, DATE_RE, TIME_RE } from "@/lib/timezone";
import { EMAIL_RE, normalizeEmail } from "@/lib/patientAuth";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { PRIVACY_LAST_UPDATED as PRIVACY_POLICY_VERSION } from "@/content/legal";

const PSYCHOLOGIST_ID = process.env.NEXT_PUBLIC_PSYCHOLOGIST_ID ?? "";

// Anti-abuse limits. Without them a bot could book every open slot (blocking
// real clients) and send confirmation emails to any address. Generous enough
// that a real person — even one booking for a partner too — never meets them.
const HOUR = 60 * 60 * 1000;
const MAX_PER_IP_PER_HOUR = 5;
const MAX_PER_EMAIL_PER_DAY = 3;
const MAX_UPCOMING_PER_PATIENT = 3; // future, not cancelled — "tooManyUpcoming" in messages/*.json says 3

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { sessionType, format, date, time, locale } = body;
    const name = String(body.name ?? "").trim();
    const email = normalizeEmail(body.email);
    const phone = String(body.phone ?? "").trim() || null;
    const note = String(body.note ?? "").trim();

    if (!sessionType || !format || !date || !time || !name || !email) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    // Health data may only be processed with explicit consent (Law 06/L-082 / GDPR art. 9).
    if (body.consent !== true) {
      return NextResponse.json({ error: "Consent is required" }, { status: 400 });
    }
    if (!["individual", "couples"].includes(sessionType) || !["video", "chat", "async"].includes(format)) {
      return NextResponse.json({ error: "Invalid session type or format" }, { status: 400 });
    }
    if (!EMAIL_RE.test(email) || name.length > 100 || email.length > 200 || note.length > 2000) {
      return NextResponse.json({ error: "Invalid details" }, { status: 400 });
    }

    if (!DATE_RE.test(date) || !TIME_RE.test(time)) {
      return NextResponse.json({ error: "Invalid date or time" }, { status: 400 });
    }
    if (phone && phone.length > 40) {
      return NextResponse.json({ error: "Invalid details" }, { status: 400 });
    }

    // Counted only for well-formed requests, so a typo never uses up a try.
    if (
      !(await rateLimit(`booking-ip:${clientIp(req.headers)}`, MAX_PER_IP_PER_HOUR, HOUR)) ||
      !(await rateLimit(`booking-email:${email}`, MAX_PER_EMAIL_PER_DAY, 24 * HOUR))
    ) {
      return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });
    }

    // Never trust the browser: the slot must really be open in her schedule.
    if (!(await isSlotAvailable(date, time))) {
      return NextResponse.json({ error: "SLOT_TAKEN" }, { status: 409 });
    }

    // Find or create the patient by (lowercased) email — one patient per email.
    const findPatient = () => supabaseAdmin.from("patients").select("id").eq("email", email).maybeSingle();
    const { data: existingPatient, error: findError } = await findPatient();
    if (findError) throw findError;

    let patientId = existingPatient?.id;

    // One email can't hold more than a few future sessions at once.
    if (patientId) {
      const { count, error: countError } = await supabaseAdmin
        .from("bookings")
        .select("id", { count: "exact", head: true })
        .eq("patient_id", patientId)
        .neq("status", "cancelled")
        .gt("scheduled_at", new Date().toISOString());
      if (countError) throw countError;
      if ((count ?? 0) >= MAX_UPCOMING_PER_PATIENT) {
        return NextResponse.json({ error: "TOO_MANY_UPCOMING" }, { status: 409 });
      }
    }

    if (!patientId) {
      const { data: newPatient, error: patientError } = await supabaseAdmin
        .from("patients")
        .insert({ name, email, phone })
        .select("id")
        .single();
      if (patientError?.code === "23505") {
        // Same email booked at the same moment in another request — use that row.
        const { data: raced } = await findPatient();
        patientId = raced?.id;
      } else if (patientError) {
        throw patientError;
      } else {
        patientId = newPatient.id;
      }
      if (!patientId) throw new Error("Could not create or find patient");
    }

    // date/time are clinic time (e.g. Kosovo), not server time (UTC on Vercel)
    const scheduledAt = clinicTimeToUtc(date, time).toISOString();

    // Auto-attach her recurring Zoom/Meet link for video sessions
    let meetingLink: string | null = null;
    if (format === "video") {
      const { data: psychologist } = await supabaseAdmin
        .from("psychologists")
        .select("default_meeting_link")
        .eq("id", PSYCHOLOGIST_ID)
        .maybeSingle();
      meetingLink = psychologist?.default_meeting_link ?? null;
    }

    const { data: booking, error: bookingError } = await supabaseAdmin
      .from("bookings")
      .insert({
        patient_id: patientId,
        psychologist_id: PSYCHOLOGIST_ID,
        session_type: sessionType,
        format,
        scheduled_at: scheduledAt,
        note: note || null,
        meeting_link: meetingLink,
        locale: locale === "en" ? "en" : "sq",
        // Proof of consent (GDPR art. 7): when, and to which policy version.
        consent_at: new Date().toISOString(),
        consent_policy_version: PRIVACY_POLICY_VERSION,
      })
      .select()
      .single();

    if (bookingError) {
      if (bookingError.code === "23505") {
        return NextResponse.json({ error: "SLOT_TAKEN" }, { status: 409 });
      }
      throw bookingError;
    }

    // Confirmation email is sent here, server-side, instead of the browser
    // calling a separate public endpoint. A failed email must not fail the booking.
    try {
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? req.nextUrl.origin;
      await sendBookingConfirmation(booking.id, siteUrl);
    } catch (emailErr) {
      console.error("Booking saved, but confirmation email failed:", emailErr);
    }

    // Only return what the booking page needs — not the private cancel_token etc.
    return NextResponse.json({ booking: { id: booking.id } });
  } catch (err) {
    console.error("Booking creation failed:", err);
    return NextResponse.json({ error: "Failed to create booking" }, { status: 500 });
  }
}
