import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { SESSION_COOKIE, UUID_RE } from "@/lib/patientAuth";

// Deletes the server-side session too, so a copied cookie stops working.
export async function POST(req: NextRequest) {
  const locale = req.nextUrl.searchParams.get("locale") === "en" ? "en" : "sq";
  const sessionId = req.cookies.get(SESSION_COOKIE)?.value ?? "";

  if (UUID_RE.test(sessionId)) {
    const { error } = await supabaseAdmin.from("patient_sessions").delete().eq("id", sessionId);
    if (error) console.error("Logout: failed to delete session:", error.message);
  }

  const response = NextResponse.redirect(new URL(`/${locale}`, req.url), 303);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
