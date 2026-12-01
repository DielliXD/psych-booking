import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowRight, LogIn } from "lucide-react";
import { UUID_RE } from "@/lib/patientAuth";

// The page behind the login link in the email. Opening it does NOT sign in:
// email providers (Outlook Safe Links, Gmail, antivirus) open links on their
// own to scan them, and that used to burn the one-time token before the
// patient ever clicked. Signing in happens only when the patient presses the
// button, which POSTs the token to /api/auth/patient/verify. Scanners open
// pages; they don't submit forms. Works without JavaScript (plain form).
export const dynamic = "force-dynamic";

export default async function LoginConfirmPage({
  params: { locale },
  searchParams,
}: {
  params: { locale: string };
  searchParams: { token?: string };
}) {
  setRequestLocale(locale);
  const t = await getTranslations("login");
  const token = typeof searchParams.token === "string" ? searchParams.token : "";
  const valid = UUID_RE.test(token);

  return (
    <div className="mx-auto max-w-md px-page py-14 sm:py-24">
      <div className="rounded-[1.75rem] border border-line bg-white p-6 text-center shadow-card sm:p-9 dark:border-mist/10 dark:bg-mist/[0.03]">
        <div className="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-full bg-apricot text-ink shadow-lifted">
          <LogIn size={28} aria-hidden="true" />
        </div>
        {valid ? (
          <>
            <h1 className="mb-3 text-2xl font-semibold tracking-tight sm:text-[1.75rem]">{t("confirmTitle")}</h1>
            <p className="mb-7 leading-relaxed text-stone dark:text-haze">{t("confirmBody")}</p>
            <form method="POST" action="/api/auth/patient/verify">
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="locale" value={locale === "en" ? "en" : "sq"} />
              <button
                type="submit"
                className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-pine px-7 font-semibold text-white transition-colors hover:bg-pineDark dark:bg-apricot dark:text-ink"
              >
                {t("confirmButton")}
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="mb-3 text-2xl font-semibold tracking-tight sm:text-[1.75rem]">{t("title")}</h1>
            <p role="alert" className="mb-7 rounded-2xl bg-clay/10 px-4 py-3 text-clay dark:text-apricot">
              {t("expired")}
            </p>
            <Link
              href={`/${locale}/login`}
              className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-pine px-7 font-semibold text-white transition-colors hover:bg-pineDark dark:bg-apricot dark:text-ink"
            >
              {t("send")}
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
