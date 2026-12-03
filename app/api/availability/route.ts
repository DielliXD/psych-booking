import { NextRequest, NextResponse } from "next/server";
import { BOOKING_WINDOW_DAYS, getAvailabilityRange, getAvailableSlots, getBookableDays } from "@/lib/availability";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { addDays, DATE_RE, todayInClinic } from "@/lib/timezone";

export const dynamic = "force-dynamic";

// GET ?date=YYYY-MM-DD → { slots } for one day.
// GET ?range → { days } for the whole booking window (the booking calendar).
// GET ?next=3 → { days } for the next N days with open times (home page).
// &token=<cancel_token> keeps a rescheduled booking's own slot free.
// Only times are returned, never who booked, so this is safe to expose.
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;

  try {
    const today = todayInClinic();
    const firstDay = addDays(today, 1);
    const lastDay = addDays(today, BOOKING_WINDOW_DAYS);

    let ignoreBookingId: string | undefined;
    const token = params.get("token");
    if (token) {
      const { data } = await supabaseAdmin.from("bookings").select("id").eq("cancel_token", token).maybeSingle();
      ignoreBookingId = data?.id;
    }

    if (params.get("range") !== null) {
      return NextResponse.json({ days: await getBookableDays({ ignoreBookingId }) });
    }

    const next = params.get("next");
    if (next !== null) {
      const wanted = Math.min(Math.max(parseInt(next, 10) || 3, 1), 5);
      const all = await getAvailabilityRange(firstDay, lastDay);
      return NextResponse.json({ days: all.filter((d) => d.slots.length).slice(0, wanted) });
    }

    const date = params.get("date") ?? "";
    if (!DATE_RE.test(date)) {
      return NextResponse.json({ error: "date must be YYYY-MM-DD" }, { status: 400 });
    }

    const slots = await getAvailableSlots(date, { ignoreBookingId });
    return NextResponse.json({ slots });
  } catch (err) {
    console.error("Availability lookup failed:", err);
    return NextResponse.json({ error: "Failed to load availability" }, { status: 500 });
  }
}
