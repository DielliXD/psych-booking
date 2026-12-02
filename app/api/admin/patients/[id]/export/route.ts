import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { requireAdmin } from "@/lib/requireAdmin";
import { UUID_RE } from "@/lib/patientAuth";

// GET /api/admin/patients/:id/export — admin only.
// Everything stored about one patient, as a JSON file, for a GDPR access or
// portability request (art. 15 / 20): profile, bookings (with consent
// record), messages and session notes. The therapist reviews it before
// sending it on — session notes may be withheld where the law allows.
// The private manage-link token is left out: it's a key, not information.
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await requireAdmin(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data: patient, error } = await supabaseAdmin
    .from("patients")
    .select("id, name, email, phone, has_account, created_at")
    .eq("id", params.id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Failed to load patient" }, { status: 500 });
  if (!patient) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data: bookings, error: bookingsError } = await supabaseAdmin
    .from("bookings")
    .select(
      "id, session_type, format, scheduled_at, duration_minutes, status, note, meeting_link, locale, consent_at, consent_policy_version, reminder_sent_at, created_at",
    )
    .eq("patient_id", patient.id)
    .order("scheduled_at", { ascending: true });
  if (bookingsError) return NextResponse.json({ error: "Failed to load bookings" }, { status: 500 });

  const ids = (bookings ?? []).map((b) => b.id);
  const [{ data: messages }, { data: notes }] = ids.length
    ? await Promise.all([
        supabaseAdmin.from("messages").select("booking_id, sender, content, sent_at").in("booking_id", ids).order("sent_at"),
        supabaseAdmin.from("session_notes").select("booking_id, notes, created_at").in("booking_id", ids),
      ])
    : [{ data: [] }, { data: [] }];

  const body = {
    exportedAt: new Date().toISOString(),
    patient,
    bookings: (bookings ?? []).map((b) => ({
      ...b,
      messages: (messages ?? []).filter((m) => m.booking_id === b.id).map(({ booking_id: _, ...m }) => m),
      sessionNotes: (notes ?? []).filter((n) => n.booking_id === b.id).map(({ booking_id: _, ...n }) => n),
    })),
  };

  const day = body.exportedAt.slice(0, 10);
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="patient-data-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
