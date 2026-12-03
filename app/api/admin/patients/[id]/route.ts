import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { requireAdmin } from "@/lib/requireAdmin";
import { UUID_RE, normalizeEmail } from "@/lib/patientAuth";

// Admin only. Erases a patient for good (GDPR art. 17); the delete cascades to their
// bookings, messages, notes and sessions. The patient's email must be typed to confirm.
// Emails already sent and Resend's logs aren't covered.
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

  console.info(`Patient erased on request (${bookingCount ?? 0} bookings removed).`);
  return NextResponse.json({ ok: true, bookingsDeleted: bookingCount ?? 0 });
}
