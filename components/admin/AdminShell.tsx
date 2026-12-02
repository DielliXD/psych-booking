"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { NextIntlClientProvider, useTranslations, type AbstractIntlMessages } from "next-intl";
import { CalendarClock, Home, Inbox, LogOut, Settings, type LucideIcon } from "lucide-react";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Logo } from "@/components/Logo";
import { useAdminSession } from "@/lib/useAdminSession";
import { supabase } from "@/lib/supabase";

// The admin panel's frame (Albanian only): text + theme providers, the login gate, the
// top bar, and the navigation (in the top bar from md up, as a bottom tab
// bar on phones so every section is one thumb-tap away).
export function AdminShell({
  messages,
  children,
}: {
  messages: AbstractIntlMessages;
  children: React.ReactNode;
}) {
  return (
    <ThemeProvider>
      <NextIntlClientProvider locale="sq" messages={messages} timeZone="Europe/Belgrade">
        <Gate>{children}</Gate>
      </NextIntlClientProvider>
    </ThemeProvider>
  );
}

const NAV: { href: string; key: "today" | "bookings" | "calendar" | "settings"; icon: LucideIcon }[] = [
  { href: "/admin/today", key: "today", icon: Home },
  { href: "/admin/bookings", key: "bookings", icon: Inbox },
  { href: "/admin/calendar", key: "calendar", icon: CalendarClock },
  { href: "/admin/settings", key: "settings", icon: Settings },
];

function Gate({ children }: { children: React.ReactNode }) {
  const t = useTranslations("admin");
  const { isAuthenticated, loading } = useAdminSession();
  const pathname = usePathname();
  const router = useRouter();
  const isLoginPage = pathname === "/admin/login";

  useEffect(() => {
    if (!loading && !isAuthenticated && !isLoginPage) router.replace("/admin/login");
  }, [loading, isAuthenticated, isLoginPage, router]);

  if (isLoginPage) return <>{children}</>;

  if (loading || !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-linen dark:bg-night" aria-busy="true">
        <p className="text-stone dark:text-haze">{t("loading")}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-linen text-ink dark:bg-night dark:text-mist">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-linen/85 pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-mist/10 dark:bg-night/85">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-page">
          <Link href="/admin/today" className="flex min-h-[44px] shrink-0 items-center gap-2.5">
            <Logo size={32} />
            <span className="font-display text-lg font-semibold tracking-tight">Shprehu</span>
            <span className="rounded-full bg-mint px-2 py-0.5 text-xs font-semibold text-pineDark dark:bg-mist/10 dark:text-mist">
              {t("brand")}
            </span>
          </Link>

          <nav aria-label={t("nav.main")} className="ml-4 hidden items-center gap-1 md:flex">
            {NAV.map(({ href, key }) => {
              const active = pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-[44px] items-center rounded-full px-4 text-[0.95rem] font-medium transition-colors ${
                    active
                      ? "bg-night text-mist dark:bg-mist/10"
                      : "text-stone hover:bg-pine/10 hover:text-ink dark:text-haze dark:hover:bg-mist/10 dark:hover:text-mist"
                  }`}
                >
                  {t(`nav.${key}`)}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
              aria-label={t("signOut")}
              className="inline-flex h-11 min-w-[44px] items-center justify-center gap-2 rounded-full px-3 text-stone transition-colors hover:bg-clay/10 hover:text-clay dark:text-haze dark:hover:text-apricot"
            >
              <LogOut size={18} aria-hidden="true" />
              <span className="hidden text-[0.95rem] font-medium sm:inline">{t("signOut")}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-page pb-28 pt-8 sm:pt-10 md:pb-16">{children}</main>

      {/* Phones: bottom tab bar */}
      <nav
        aria-label={t("nav.main")}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-linen/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden dark:border-mist/10 dark:bg-night/95"
      >
        <ul className="mx-auto flex max-w-md px-page">
          {NAV.map(({ href, key, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <li key={href} className="flex-1">
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[60px] flex-col items-center justify-center gap-1 text-xs font-semibold short:min-h-[48px] ${
                    active ? "text-pine dark:text-apricot" : "text-stone dark:text-haze"
                  }`}
                >
                  <Icon size={20} aria-hidden="true" />
                  {t(`nav.${key}`)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
