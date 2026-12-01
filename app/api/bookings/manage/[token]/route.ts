import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { EXPIRED_RESPONSE, isManageLinkExpired } from "@/lib/manageLink";

export async function GET(req: NextRequest, { params }: { params: { token: string } }) {
  const { data: booking, error } = await supabaseAdmin
    .from("bookings")
    .select("id, session_type, format, scheduled_at, status, meeting_link, patients(name, email)")
    .eq("cancel_token", params.token)
    .maybeSingle();

  if (error || !booking) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  // Old link: show nothing about the booking (see lib/manageLink.ts).
  if (isManageLinkExpired(booking.scheduled_at)) {
    return NextResponse.json(EXPIRED_RESPONSE, { status: 410 });
  }

  return NextResponse.json({ booking });
}
