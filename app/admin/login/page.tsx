"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, MailCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function AdminLoginPage() {
  const t = useTranslations("admin.login");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    // shouldCreateUser: false → a link goes only to an account that already
    // exists; typing a new email never creates an Auth user. Even then,
    // admin access needs a row in admin_users (migration 009).
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/admin/calendar`, shouldCreateUser: false },
    });
    setSending(false);
    // Unknown emails get the same answer as known ones, so the form can't be
    // used to find out which address is the admin's. Only rate limits show.
    if (error && error.status === 429) setError(t("tooMany"));
    else setSent(true);
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-linen px-page py-20 text-ink dark:bg-night dark:text-mist">
      <div className="absolute right-0 top-0 flex items-center gap-1 px-page pt-[max(1rem,env(safe-area-inset-top))]">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm rounded-[1.75rem] border border-line bg-white p-6 shadow-card sm:p-8 dark:border-mist/10 dark:bg-mist/[0.04]">
        {sent ? (
          <div className="text-center" role="status">
            <div className="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-full bg-apricot text-ink shadow-lifted">
              <MailCheck size={28} aria-hidden="true" />
            </div>
            <h1 className="mb-3 font-display text-2xl font-semibold tracking-tight">{t("sentTitle")}</h1>
            <p className="leading-relaxed text-stone dark:text-haze">{t("sent")}</p>
          </div>
        ) : (
          <>
            <div className="mb-6 flex items-center gap-2.5">
              <Logo size={36} />
              <span className="font-display text-lg font-semibold tracking-tight">Shprehu</span>
            </div>
            <h1 className="mb-2 font-display text-2xl font-semibold tracking-tight">{t("title")}</h1>
            <p className="mb-6 leading-relaxed text-stone dark:text-haze">{t("intro")}</p>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="admin-email" className="mb-1.5 block text-[0.95rem] font-semibold">
                  {t("email")}
                </label>
                <input
                  id="admin-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("emailPlaceholder")}
                  className="w-full rounded-xl border border-line bg-white px-4 py-3 text-base text-ink outline-none transition-colors placeholder:text-stone/60 focus:border-pine focus:ring-2 focus:ring-pine/15 dark:border-mist/15 dark:bg-mist/[0.04] dark:text-mist dark:focus:border-apricot"
                />
              </div>
              {error && (
                <p role="alert" className="rounded-xl bg-clay/10 px-4 py-3 text-clay dark:text-apricot">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={sending}
                className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-pine px-6 font-semibold text-white transition-colors hover:bg-pineDark disabled:opacity-60 dark:bg-apricot dark:text-ink"
              >
                {sending ? t("sending") : t("send")}
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
