import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { requireAdmin } from "@/lib/requireAdmin";
import { UUID_RE, normalizeEmail } from "@/lib/patientAuth";

// DELETE /api/admin/patients/:id   { confirmEmail: "<the patient's email>" }
// Admin only. Permanently erases one patient (GDPR art. 17, "right to be
// forgotten"). Deleting the patients row cascades to their bookings,
// messages, session notes, login sessions and login tokens (see the
// `on delete cascade` foreign keys in supabase/schema.sql). Typing the
// patient's email is required, so a stray click can't erase anyone.
// Not covered here: emails already delivered, and the email provider's
// own sending logs — those follow Resend's retention.
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await requireAdmin(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const confirmEmail = normalizeEmail(body.confirmEmail);

  const { data: patient, error } = await supabaseAdmin
    .from("patients")
    .select("id, email")
    .eq("id", params.id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Failed to load patient" }, { status: 500 });
  if (!patient) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (!confirmEmail || confirmEmail !== normalizeEmail(patient.email)) {
    return NextResponse.json({ error: "The email doesn't match this patient." }, { status: 400 });
  }

  const { count: bookingCount } = await supabaseAdmin
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("patient_id", patient.id);

  const { error: deleteError } = await supabaseAdmin.from("patients").delete().eq("id", patient.id);
  if (deleteError) {
    console.error("Patient delete failed:", deleteError.message);
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 });
  }

  // Nothing identifying in the log — just that it happened.
  console.info(`Patient erased on request (${bookingCount ?? 0} bookings removed).`);
  return NextResponse.json({ ok: true, bookingsDeleted: bookingCount ?? 0 });
}
