"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, CalendarDays, MessageCircle, Sun, Video } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  addDays,
  clinicTimeToUtc,
  formatClinicDateTime,
  formatDateLabel,
  todayInClinic,
  utcToClinic,
} from "@/lib/timezone";

// "Sot": the first page after login. What's on today, what's coming this
// week, which message threads wait for a reply, and who booked recently.

interface Patient {
  name: string;
}

interface Session {
  id: string;
  session_type: string;
  format: string;
  scheduled_at: string;
  duration_minutes: number | null;
  status: string;
  meeting_link: string | null;
  created_at: string;
  patients: Patient | Patient[] | null;
}

interface Thread {
  bookingId: string;
  name: string;
  content: string;
  sentAt: string;
}

const SESSION_FIELDS =
  "id, session_type, format, scheduled_at, duration_minutes, status, meeting_link, created_at, patients(name)";

function patientName(s: { patients: Patient | Patient[] | null }) {
  const p = Array.isArray(s.patients) ? s.patients[0] : s.patients;
  return p?.name ?? "—";
}

export default function AdminTodayPage() {
  const t = useTranslations("admin.overview");
  const nav = useTranslations("admin.nav");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [recent, setRecent] = useState<Session[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [now, setNow] = useState(() => new Date());

  const today = todayInClinic();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const from = clinicTimeToUtc(today, "00:00").toISOString();
      // Today plus the next 7 days.
      const to = clinicTimeToUtc(addDays(today, 8), "00:00").toISOString();
      const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();

      const [week, latest, msgs] = await Promise.all([
        supabase
          .from("bookings")
          .select(SESSION_FIELDS)
          .gte("scheduled_at", from)
          .lt("scheduled_at", to)
          .neq("status", "cancelled")
          .order("scheduled_at", { ascending: true }),
        supabase.from("bookings").select(SESSION_FIELDS).order("created_at", { ascending: false }).limit(5),
        supabase
          .from("messages")
          .select("booking_id, sender, content, sent_at, bookings(status, patients(name))")
          .gte("sent_at", since)
          .order("sent_at", { ascending: false })
          .limit(300),
      ]);
      if (cancelled) return;
      if (week.error || latest.error || msgs.error) {
        setState("error");
        return;
      }

      // A thread waits for a reply when its newest message is the patient's.
      const seen = new Set<string>();
      const waiting: Thread[] = [];
      for (const m of (msgs.data as any[]) ?? []) {
        if (seen.has(m.booking_id)) continue;
        seen.add(m.booking_id);
        const booking = Array.isArray(m.bookings) ? m.bookings[0] : m.bookings;
        if (m.sender !== "patient" || !booking || booking.status === "cancelled") continue;
        waiting.push({ bookingId: m.booking_id, name: patientName(booking), content: m.content, sentAt: m.sent_at });
      }

      setSessions((week.data as any) ?? []);
      setRecent((latest.data as any) ?? []);
      setThreads(waiting);
      setState("ready");
    })();
    return () => {
      cancelled = true;
    };
  }, [today]);

  // Keeps "Tani" / "Kaloi" current while the page stays open.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const heading = formatClinicDateTime(now, "sq", { dateStyle: "full" }).replace(/ \d{4}$/, "");
  const todays = sessions.filter((s) => utcToClinic(s.scheduled_at).date === today);
  const upcoming = sessions.filter((s) => utcToClinic(s.scheduled_at).date !== today);

  return (
    <div className="space-y-8 sm:space-y-10">
      <header>
        <p className="mb-3 inline-flex items-center gap-2.5 text-sm font-semibold uppercase tracking-widest text-clay dark:text-apricot">
          <span className="h-2 w-2 rounded-full bg-apricot" aria-hidden="true" />
          {nav("today")}
        </p>
        <h1 className="text-display-md font-semibold first-letter:uppercase">{heading}</h1>
      </header>

      {state === "error" && (
        <p role="alert" className="rounded-2xl bg-clay/10 px-5 py-4 text-clay dark:text-apricot">
          {t("error")}
        </p>
      )}

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-busy={state === "loading"}>
        <Stat icon={Sun} label={t("stats.today")} value={todays.length} loading={state === "loading"} accent />
        <Stat icon={CalendarDays} label={t("stats.week")} value={upcoming.length} loading={state === "loading"} />
        <Stat icon={MessageCircle} label={t("stats.waiting")} value={threads.length} loading={state === "loading"} />
      </dl>

      {state !== "error" && (
        <div className="grid grid-cols-1 gap-8 sm:gap-10 lg:grid-cols-5 lg:gap-8">
          <div className="min-w-0 space-y-8 sm:space-y-10 lg:col-span-3">
            <Section title={t("todayTitle")}>
              {state === "loading" ? (
                <Skeleton rows={2} />
              ) : todays.length === 0 ? (
                <Empty>{t("todayEmpty")}</Empty>
              ) : (
                <ul className="space-y-3">
                  {todays.map((s) => (
                    <SessionRow key={s.id} session={s} now={now} highlight />
                  ))}
                </ul>
              )}
            </Section>

            <Section title={t("nextTitle")}>
              {state === "loading" ? (
                <Skeleton rows={3} />
              ) : upcoming.length === 0 ? (
                <Empty>{t("nextEmpty")}</Empty>
              ) : (
                <div className="space-y-6">
                  {groupByDay(upcoming).map(([date, list]) => (
                    <div key={date}>
                      <h3 className="mb-2.5 text-sm font-semibold uppercase tracking-wider text-stone dark:text-haze">
                        {date === addDays(today, 1) ? t("tomorrow") : formatDateLabel(date, "sq")}
                      </h3>
                      <ul className="space-y-3">
                        {list.map((s) => (
                          <SessionRow key={s.id} session={s} now={now} />
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </div>

          <div className="min-w-0 space-y-8 sm:space-y-10 lg:col-span-2">
            <Section title={t("waitingTitle")}>
              {state === "loading" ? (
                <Skeleton rows={2} />
              ) : threads.length === 0 ? (
                <Empty>{t("waitingEmpty")}</Empty>
              ) : (
                <ul className="space-y-3">
                  {threads.map((m) => (
                    <li key={m.bookingId}>
                      <Link
                        href={`/admin/bookings#b-${m.bookingId}`}
                        className="block rounded-2xl border border-line bg-white p-4 transition-colors hover:border-pine/40 dark:border-mist/10 dark:bg-mist/[0.04] dark:hover:border-mist/25"
                      >
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate font-semibold">{m.name}</span>
                          <span className="shrink-0 text-sm text-stone dark:text-haze">
                            {formatClinicDateTime(m.sentAt, "sq")}
                          </span>
                        </span>
                        <span className="mt-1 line-clamp-2 break-words text-[0.95rem] leading-relaxed text-stone dark:text-haze">
                          {m.content}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title={t("recentTitle")}>
              {state === "loading" ? (
                <Skeleton rows={3} />
              ) : recent.length === 0 ? (
                <Empty>{t("recentEmpty")}</Empty>
              ) : (
                <>
                  <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white dark:divide-mist/10 dark:border-mist/10 dark:bg-mist/[0.04]">
                    {recent.map((s) => (
                      <RecentRow key={s.id} session={s} now={now} />
                    ))}
                  </ul>
                  <Link
                    href="/admin/bookings"
                    className="mt-3 inline-flex min-h-[44px] items-center gap-2 font-semibold text-pine hover:underline dark:text-apricot"
                  >
                    {t("seeAll")}
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </>
              )}
            </Section>
          </div>
        </div>
      )}
    </div>
  );
}

function groupByDay(list: Session[]): [string, Session[]][] {
  const map = new Map<string, Session[]>();
  for (const s of list) {
    const d = utcToClinic(s.scheduled_at).date;
    map.set(d, [...(map.get(d) ?? []), s]);
  }
  return Array.from(map.entries());
}

function Stat({
  icon: Icon,
  label,
  value,
  loading,
  accent = false,
}: {
  icon: typeof Sun;
  label: string;
  value: number;
  loading: boolean;
  accent?: boolean;
}) {
  return (
    <div
      className={`flex items-center gap-4 rounded-2xl p-4 sm:flex-col sm:items-start sm:gap-3 sm:p-5 ${
        accent
          ? "bg-night text-mist dark:bg-mist/[0.07] dark:ring-1 dark:ring-inset dark:ring-mist/10"
          : "border border-line bg-white dark:border-mist/10 dark:bg-mist/[0.04]"
      }`}
    >
      <span
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
          accent ? "bg-apricot text-ink" : "bg-mint text-pineDark dark:bg-mist/10 dark:text-mist"
        }`}
        aria-hidden="true"
      >
        <Icon size={18} />
      </span>
      <dt className={`min-w-0 flex-1 font-medium sm:order-last ${accent ? "text-haze" : "text-stone dark:text-haze"}`}>
        {label}
      </dt>
      <dd className="font-display text-3xl font-semibold leading-none tracking-tight tabular-nums sm:text-4xl">
        {loading ? <span className="inline-block h-8 w-8 animate-pulse rounded-lg bg-current opacity-10" /> : value}
      </dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-4 font-display text-xl font-semibold tracking-tight sm:text-2xl">{title}</h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-line px-5 py-6 text-stone dark:border-mist/15 dark:text-haze">
      {children}
    </p>
  );
}

function Skeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-[76px] animate-pulse rounded-2xl bg-line/60 dark:bg-mist/[0.06]" />
      ))}
    </div>
  );
}

function SessionMeta({ session: s }: { session: Session }) {
  const l = useTranslations("admin.labels");
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.95rem] text-stone dark:text-haze">
      <span>
        {l(s.session_type as "individual")} · {l(s.format as "video")}
      </span>
      {s.status === "pending" && (
        <span className="rounded-full bg-apricot/20 px-2 py-0.5 text-xs font-semibold text-clay dark:text-apricot">
          {l("status.pending")}
        </span>
      )}
    </span>
  );
}

function SessionRow({ session: s, now, highlight = false }: { session: Session; now: Date; highlight?: boolean }) {
  const t = useTranslations("admin.overview");
  const start = new Date(s.scheduled_at);
  const end = new Date(start.getTime() + (s.duration_minutes ?? 50) * 60_000);
  const live = highlight && now >= start && now < end;
  const over = highlight && now >= end;

  return (
    <li
      className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border p-4 ${
        live
          ? "border-apricot bg-apricot/10 dark:bg-apricot/[0.08]"
          : "border-line bg-white dark:border-mist/10 dark:bg-mist/[0.04]"
      } ${over ? "opacity-60" : ""}`}
    >
      <span className="w-14 shrink-0 font-display text-xl font-semibold tabular-nums">
        {utcToClinic(s.scheduled_at).time}
      </span>
      <span className="min-w-0 flex-1 basis-0">
        <span className="flex items-center gap-2">
          <span className="truncate font-semibold">{patientName(s)}</span>
          {live && (
            <span className="shrink-0 rounded-full bg-apricot px-2 py-0.5 text-xs font-semibold text-ink">{t("now")}</span>
          )}
          {over && <span className="shrink-0 text-xs font-semibold text-stone dark:text-haze">{t("done")}</span>}
        </span>
        <SessionMeta session={s} />
      </span>
      {highlight && !over && s.format === "video" && s.meeting_link ? (
        <a
          href={s.meeting_link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-pine px-5 font-semibold text-white transition-colors hover:bg-pineDark sm:w-auto dark:bg-apricot dark:text-ink"
        >
          <Video size={18} aria-hidden="true" />
          {t("join")}
        </a>
      ) : (
        <Link
          href={`/admin/bookings#b-${s.id}`}
          aria-label={`${t("open")}: ${patientName(s)}`}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone transition-colors hover:bg-pine/10 hover:text-ink dark:text-haze dark:hover:bg-mist/10 dark:hover:text-mist"
        >
          <ArrowRight size={18} aria-hidden="true" />
        </Link>
      )}
    </li>
  );
}

function RecentRow({ session: s, now }: { session: Session; now: Date }) {
  const t = useTranslations("admin.overview");
  const l = useTranslations("admin.labels");
  const isNew = now.getTime() - new Date(s.created_at).getTime() < 48 * 3600 * 1000;
  return (
    <li>
      <Link
        href={`/admin/bookings#b-${s.id}`}
        className="flex items-start gap-3 p-4 transition-colors hover:bg-mint/40 dark:hover:bg-mist/[0.05]"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate font-semibold">{patientName(s)}</span>
            {isNew && (
              <span className="shrink-0 rounded-full bg-mint px-2 py-0.5 text-xs font-semibold text-pineDark dark:bg-apricot/20 dark:text-apricot">
                {t("isNew")}
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-[0.95rem] text-stone dark:text-haze">
            {formatClinicDateTime(s.scheduled_at, "sq")}
            {s.status === "cancelled" && ` · ${l("status.cancelled")}`}
          </span>
          <span className="mt-0.5 block text-sm text-stone/80 dark:text-haze/80">
            {t("booked", { when: formatClinicDateTime(s.created_at, "sq") })}
          </span>
        </span>
      </Link>
    </li>
  );
}
