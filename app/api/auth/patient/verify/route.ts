import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { SESSION_COOKIE, SESSION_TTL_MS, UUID_RE } from "@/lib/patientAuth";

const loc = (value: unknown) => (value === "en" ? "en" : "sq");
// 303 so the browser follows a POST with a plain GET.
const redirect = (req: NextRequest, path: string) => NextResponse.redirect(new URL(path, req.url), 303);

// GET: older login emails link here. It only redirects to the confirm page,
// so an email scanner opening the link can't burn the token.
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const locale = loc(req.nextUrl.searchParams.get("locale"));
  if (!UUID_RE.test(token)) return redirect(req, `/${locale}/login?error=expired`);
  return redirect(req, `/${locale}/login/confirm?token=${token}`);
}

// POST (form from /[locale]/login/confirm): uses the token and starts a 30-day session.
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const token = String(form?.get("token") ?? "");
  const locale = loc(form?.get("locale"));
  const fail = () => redirect(req, `/${locale}/login?error=expired`);

  if (!UUID_RE.test(token)) return fail();

  // Atomic: only succeeds if the token is unused and not expired.
  const now = new Date().toISOString();
  const { data: consumed, error } = await supabaseAdmin
    .from("patient_login_tokens")
    .update({ used_at: now })
    .eq("id", token)
    .is("used_at", null)
    .gt("expires_at", now)
    .select("patient_id")
    .maybeSingle();

  if (error) console.error("Login token check failed:", error.message);
  if (!consumed) return fail();

  const { data: session, error: sessionError } = await supabaseAdmin
    .from("patient_sessions")
    .insert({ patient_id: consumed.patient_id, expires_at: new Date(Date.now() + SESSION_TTL_MS).toISOString() })
    .select("id")
    .single();

  if (sessionError || !session) {
    console.error("Could not create patient session:", sessionError?.message);
    return fail();
  }

  const response = redirect(req, `/${locale}/dashboard`);
  response.cookies.set(SESSION_COOKIE, session.id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: SESSION_TTL_MS / 1000,
    path: "/",
  });
  return response;
}
