import type { NextRequest } from "next/server";
import { supabaseAdmin } from "./supabaseAdmin";

// Server only. Checks the Bearer token with Supabase Auth, then requires the user
// to be in admin_users (migration 009). Being logged in alone is not enough.
export async function requireAdmin(req: NextRequest): Promise<boolean> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
  if (!token) return false;

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) {
    if (error) console.warn("Admin auth check failed:", error.message);
    return false;
  }

  const { data: admin, error: adminError } = await supabaseAdmin
    .from("admin_users")
    .select("user_id")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (adminError) {
    console.error("Admin list check failed:", adminError.message);
    return false;
  }
  return !!admin;
}
