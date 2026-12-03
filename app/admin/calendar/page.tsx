"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarOff, ChevronDown, Plus, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { addDays, clinicTimeToUtc, formatDateLabel, todayInClinic } from "@/lib/timezone";

const PSYCHOLOGIST_ID = process.env.NEXT_PUBLIC_PSYCHOLOGIST_ID ?? "";

const DAY_NAMES = ["E diel", "E hënë", "E martë", "E mërkurë", "E enjte", "E premte", "E shtunë"];
const WEEK = [1, 2, 3, 4, 5, 6, 0];

interface Rule {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
}

interface Exception {
  id: string;
  date: string;
  reason: string | null;
}

type Notice = { text: string; error?: boolean } | null;

const BTN =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-4 text-[0.95rem] font-semibold transition-colors disabled:opacity-50";
const BTN_PRIMARY = `${BTN} bg-pine text-white hover:bg-pineDark dark:bg-apricot dark:text-ink`;
const BTN_GHOST = `${BTN} text-stone hover:bg-pine/5 hover:text-ink dark:text-haze dark:hover:bg-mist/10 dark:hover:text-mist`;
const INPUT =
  "w-full rounded-xl border border-line bg-white px-4 py-3 text-base text-ink outline-none transition-colors placeholder:text-stone/60 focus:border-pine focus:ring-2 focus:ring-pine/15 dark:border-mist/15 dark:bg-mist/[0.04] dark:text-mist dark:[color-scheme:dark] dark:focus:border-apricot";
const LABEL = "mb-1.5 block text-[0.95rem] font-semibold";

// Native time inputs follow the browser's locale (09:00 AM), so pick from a 24-hour list.
const TIME_OPTIONS = Array.from({ length: 36 }, (_, i) => {
  const m = 6 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});

const hhmm = (t: string) => t.slice(0, 5);
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
// Same rule as lib/availability.ts: a session starts every hour while a full hour still fits.
const slotCount = (start: string, end: string) => Math.max(0, Math.floor((minutes(end) - minutes(start)) / 60));

function longDate(date: string) {
  return `${formatDateLabel(date, "sq")} ${date.slice(0, 4)}`;
}

export default function AdminCalendarPage() {
  const t = useTranslations("admin.schedule");
  const nav = useTranslations("admin.nav");
  const [rules, setRules] = useState<Rule[]>([]);
  const [exceptions, setExceptions] = useState<Exception[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  async function loadData() {
    const [r, e] = await Promise.all([
      supabase
        .from("availability_rules")
        .select("id, day_of_week, start_time, end_time")
        .eq("psychologist_id", PSYCHOLOGIST_ID)
        .order("start_time"),
      supabase
        .from("availability_exceptions")
        .select("id, date, reason")
        .eq("psychologist_id", PSYCHOLOGIST_ID)
        .order("date"),
    ]);
    if (r.error || e.error) {
      setState("error");
      return;
    }
    setRules(r.data ?? []);
    setExceptions(e.data ?? []);
    setState("ready");
  }

  useEffect(() => {
    loadData();
  }, []);

  return (
    <div className="space-y-10 sm:space-y-12">
      <header>
        <p className="mb-3 inline-flex items-center gap-2.5 text-sm font-semibold uppercase tracking-widest text-clay dark:text-apricot">
          <span className="h-2 w-2 rounded-full bg-apricot" aria-hidden="true" />
          {nav("calendar")}
        </p>
        <h1 className="text-display-md font-semibold">{t("title")}</h1>
      </header>

      {state === "error" && (
        <p role="alert" className="rounded-2xl bg-clay/10 px-5 py-4 text-clay dark:text-apricot">
          {t("error")}
        </p>
      )}

      {state === "loading" && (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl bg-line/60 dark:bg-mist/[0.06]" />
          ))}
        </div>
      )}

      {state === "ready" && (
        <>
          <WeeklySchedule rules={rules} onChange={loadData} />
          <BlockedDates exceptions={exceptions} onChange={loadData} />
        </>
      )}
    </div>
  );
}

function SectionHeading({ title, intro }: { title: string; intro: string }) {
  return (
    <div className="mb-5">
      <h2 className="font-display text-xl font-semibold tracking-tight sm:text-2xl">{title}</h2>
      <p className="mt-1.5 max-w-2xl leading-relaxed text-stone dark:text-haze">{intro}</p>
    </div>
  );
}

function NoticeText({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return (
    <p
      role={notice.error ? "alert" : "status"}
      className={`text-[0.95rem] ${notice.error ? "text-clay dark:text-apricot" : "text-pine dark:text-mist"}`}
    >
      {notice.text}
    </p>
  );
}

function WeeklySchedule({ rules, onChange }: { rules: Rule[]; onChange: () => Promise<void> }) {
  const t = useTranslations("admin.schedule");
  const [adding, setAdding] = useState<number | null>(null);

  return (
    <section>
      <SectionHeading title={t("weeklyTitle")} intro={t("weeklyIntro")} />
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white dark:divide-mist/10 dark:border-mist/10 dark:bg-mist/[0.04]">
        {WEEK.map((day) => {
          const dayRules = rules.filter((r) => r.day_of_week === day);
          return (
            <li key={day} className="p-4 sm:px-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <span className="font-semibold sm:w-32 sm:shrink-0 sm:pt-2.5">{DAY_NAMES[day]}</span>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  {dayRules.length === 0 && adding !== day && (
                    <span className="mr-1 text-stone dark:text-haze">{t("closed")}</span>
                  )}
                  {dayRules.map((r) => (
                    <RuleChip key={r.id} rule={r} onRemoved={onChange} />
                  ))}
                  {adding !== day && (
                    <button
                      type="button"
                      onClick={() => setAdding(day)}
                      aria-label={t("addFor", { day: DAY_NAMES[day] })}
                      className={`${BTN} border border-dashed border-line px-3 text-pine hover:border-pine/40 hover:bg-pine/5 dark:border-mist/20 dark:text-apricot dark:hover:bg-mist/10`}
                    >
                      <Plus size={16} aria-hidden="true" />
                      {t("add")}
                    </button>
                  )}
                </div>
              </div>
              {adding === day && (
                <AddRuleForm
                  day={day}
                  existing={dayRules}
                  onCancel={() => setAdding(null)}
                  onSaved={async () => {
                    await onChange();
                    setAdding(null);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function RuleChip({ rule, onRemoved }: { rule: Rule; onRemoved: () => Promise<void> }) {
  const t = useTranslations("admin.schedule");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const range = `${hhmm(rule.start_time)}–${hhmm(rule.end_time)}`;

  async function remove() {
    setBusy(true);
    setFailed(false);
    const { error } = await supabase.from("availability_rules").delete().eq("id", rule.id);
    if (error) {
      setFailed(true);
      setBusy(false);
      return;
    }
    await onRemoved();
  }

  return (
    <span
      className={`inline-flex min-h-[44px] items-center rounded-full pl-4 ${
        failed ? "bg-clay/10 text-clay dark:text-apricot" : "bg-mint text-pineDark dark:bg-mist/10 dark:text-mist"
      } ${busy ? "opacity-50" : ""}`}
    >
      <span className="font-semibold tabular-nums">{range}</span>
      <span className="ml-2 text-sm opacity-75">{t("slots", { count: slotCount(rule.start_time, rule.end_time) })}</span>
      <button
        type="button"
        onClick={remove}
        disabled={busy}
        aria-label={failed ? t("failed") : t("remove", { range })}
        title={failed ? t("failed") : undefined}
        className="ml-1 inline-flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-pine/10 dark:hover:bg-mist/10"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </span>
  );
}

function AddRuleForm({
  day,
  existing,
  onCancel,
  onSaved,
}: {
  day: number;
  existing: Rule[];
  onCancel: () => void;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("admin.schedule");
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const s = minutes(start);
    const en = minutes(end);
    if (en <= s) return setNotice({ text: t("errOrder"), error: true });
    if (en - s < 60) return setNotice({ text: t("errShort"), error: true });
    if (existing.some((r) => s < minutes(r.end_time) && minutes(r.start_time) < en)) {
      return setNotice({ text: t("errOverlap"), error: true });
    }
    setSaving(true);
    setNotice(null);
    const { error } = await supabase
      .from("availability_rules")
      .insert({ psychologist_id: PSYCHOLOGIST_ID, day_of_week: day, start_time: start, end_time: end });
    if (error) {
      setSaving(false);
      return setNotice({ text: t("failed"), error: true });
    }
    await onSaved();
  }

  const count = slotCount(start, end);

  return (
    <form onSubmit={save} className="mt-3 rounded-xl border border-line p-4 sm:ml-32 dark:border-mist/10">
      <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
        <div>
          <label htmlFor={`start-${day}`} className={LABEL}>
            {t("from")}
          </label>
          <select
            id={`start-${day}`}
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className={`${INPUT} tabular-nums`}
          >
            {TIME_OPTIONS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`end-${day}`} className={LABEL}>
            {t("to")}
          </label>
          <select
            id={`end-${day}`}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            className={`${INPUT} tabular-nums`}
          >
            {TIME_OPTIONS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
      </div>
      {count > 0 && <p className="mt-2 text-[0.95rem] text-stone dark:text-haze">{t("slots", { count })}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="submit" disabled={saving} className={BTN_PRIMARY}>
          {saving ? t("saving") : t("save")}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className={BTN_GHOST}>
          {t("cancel")}
        </button>
      </div>
      <div className="mt-2">
        <NoticeText notice={notice} />
      </div>
    </form>
  );
}

function BlockedDates({ exceptions, onChange }: { exceptions: Exception[]; onChange: () => Promise<void> }) {
  const t = useTranslations("admin.schedule");
  const today = todayInClinic();
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const upcoming = exceptions.filter((e) => e.date >= today);
  const past = exceptions.filter((e) => e.date < today).reverse();

  async function block(e: React.FormEvent) {
    e.preventDefault();
    if (!date) return setNotice({ text: t("errDate"), error: true });
    if (date < today) return setNotice({ text: t("errPast"), error: true });
    if (exceptions.some((x) => x.date === date)) return setNotice({ text: t("errDuplicate"), error: true });

    setSaving(true);
    setNotice(null);
    const { error } = await supabase
      .from("availability_exceptions")
      .insert({ psychologist_id: PSYCHOLOGIST_ID, date, reason: reason.trim() || null });
    if (error) {
      setSaving(false);
      return setNotice({ text: t("failed"), error: true });
    }

    // Blocking a day doesn't touch sessions already booked on it, so say so.
    const { count } = await supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .gte("scheduled_at", clinicTimeToUtc(date, "00:00").toISOString())
      .lt("scheduled_at", clinicTimeToUtc(addDays(date, 1), "00:00").toISOString())
      .neq("status", "cancelled");

    setDate("");
    setReason("");
    setSaving(false);
    if (count) setNotice({ text: t("hasBookings", { count }), error: true });
    await onChange();
  }

  return (
    <section>
      <SectionHeading title={t("blockedTitle")} intro={t("blockedIntro")} />

      <form
        onSubmit={block}
        className="rounded-2xl border border-line bg-white p-4 sm:p-5 dark:border-mist/10 dark:bg-mist/[0.04]"
      >
        <div className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] sm:items-end">
          <div>
            <label htmlFor="block-date" className={LABEL}>
              {t("date")}
            </label>
            <input
              id="block-date"
              type="date"
              min={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={INPUT}
            />
          </div>
          <div>
            <label htmlFor="block-reason" className={LABEL}>
              {t("reason")}
            </label>
            <input
              id="block-reason"
              type="text"
              maxLength={120}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("reasonPlaceholder")}
              className={INPUT}
            />
          </div>
          <button type="submit" disabled={saving} className={`${BTN_PRIMARY} min-h-[50px]`}>
            <CalendarOff size={18} aria-hidden="true" />
            {t("block")}
          </button>
        </div>
        <div className="mt-3 empty:hidden">
          <NoticeText notice={notice} />
        </div>
      </form>

      <div className="mt-4">
        {upcoming.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-5 py-6 text-stone dark:border-mist/15 dark:text-haze">
            {t("noBlocked")}
          </p>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((x) => (
              <ExceptionRow key={x.id} exception={x} onRemoved={onChange} />
            ))}
          </ul>
        )}

        {past.length > 0 && (
          <details className="group mt-4">
            <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center gap-2 rounded-full px-3 font-medium text-stone hover:bg-pine/5 dark:text-haze dark:hover:bg-mist/10 [&::-webkit-details-marker]:hidden">
              {t("past", { count: past.length })}
              <ChevronDown size={16} className="transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ul className="mt-2 space-y-2 opacity-75">
              {past.map((x) => (
                <ExceptionRow key={x.id} exception={x} onRemoved={onChange} />
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}

function ExceptionRow({ exception: x, onRemoved }: { exception: Exception; onRemoved: () => Promise<void> }) {
  const t = useTranslations("admin.schedule");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const label = longDate(x.date);

  async function remove() {
    setBusy(true);
    setFailed(false);
    const { error } = await supabase.from("availability_exceptions").delete().eq("id", x.id);
    if (error) {
      setFailed(true);
      setBusy(false);
      return;
    }
    await onRemoved();
  }

  return (
    <li
      className={`flex items-center gap-3 rounded-2xl border border-line bg-white py-2 pl-4 pr-2 dark:border-mist/10 dark:bg-mist/[0.04] ${
        busy ? "opacity-50" : ""
      }`}
    >
      <CalendarOff size={18} className="shrink-0 text-clay dark:text-apricot" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        {x.reason && <span className="block break-words text-[0.95rem] text-stone dark:text-haze">{x.reason}</span>}
        {failed && (
          <span role="alert" className="block text-[0.95rem] text-clay dark:text-apricot">
            {t("failed")}
          </span>
        )}
      </span>
      <button
        type="button"
        onClick={remove}
        disabled={busy}
        aria-label={t("unblock", { date: label })}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone transition-colors hover:bg-clay/10 hover:text-clay dark:text-haze dark:hover:text-apricot"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </li>
  );
}
