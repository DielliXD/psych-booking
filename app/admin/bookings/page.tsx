"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  CheckCircle2,
  ChevronDown,
  Download,
  Mail,
  MailCheck,
  MessageSquare,
  NotebookPen,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { adminFetch } from "@/lib/adminFetch";
import { addDays, formatDateLabel, todayInClinic, utcToClinic } from "@/lib/timezone";

interface Patient {
  id: string;
  name: string;
  email: string;
  phone: string | null;
}

interface BookingRow {
  id: string;
  session_type: string;
  format: string;
  scheduled_at: string;
  status: string;
  note: string | null;
  patients: Patient | Patient[] | null;
}

type Tab = "upcoming" | "past" | "cancelled";
type Notice = { text: string; error?: boolean } | null;

const TABS: Tab[] = ["upcoming", "past", "cancelled"];

function patientOf(b: BookingRow): Patient | null {
  return (Array.isArray(b.patients) ? b.patients[0] : b.patients) ?? null;
}

// Shared button looks. Every control is at least 44px tall.
const BTN =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-4 text-[0.95rem] font-semibold transition-colors disabled:opacity-50";
const BTN_OUTLINE = `${BTN} border border-line text-ink hover:border-pine/40 hover:bg-pine/5 dark:border-mist/15 dark:text-mist dark:hover:bg-mist/10`;
const BTN_PRIMARY = `${BTN} bg-pine text-white hover:bg-pineDark dark:bg-apricot dark:text-ink`;
const BTN_DANGER = `${BTN} bg-clay text-white hover:opacity-90`;
const INPUT =
  "w-full rounded-xl border border-line bg-white px-4 py-3 text-base text-ink outline-none transition-colors placeholder:text-stone/60 focus:border-pine focus:ring-2 focus:ring-pine/15 dark:border-mist/15 dark:bg-mist/[0.04] dark:text-mist dark:focus:border-apricot";

export default function AdminBookingsPage() {
  const t = useTranslations("admin.bookings");
  const nav = useTranslations("admin.nav");
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [sessionNotes, setSessionNotes] = useState<Record<string, string>>({});
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [tab, setTab] = useState<Tab>("upcoming");
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const [pageNotice, setPageNotice] = useState<Notice>(null);

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    const [b, notes] = await Promise.all([
      supabase
        .from("bookings")
        .select("id, session_type, format, scheduled_at, status, note, patients(id, name, email, phone)")
        .order("scheduled_at", { ascending: true }),
      supabase.from("session_notes").select("booking_id, notes"),
    ]);
    if (b.error || notes.error) {
      setState("error");
      return;
    }
    setBookings((b.data as any) ?? []);
    const map: Record<string, string> = {};
    (notes.data ?? []).forEach((n: { booking_id: string; notes: string }) => (map[n.booking_id] = n.notes));
    setSessionNotes(map);
    setState("ready");
  }

  const groups = useMemo(() => {
    const now = new Date();
    const out: Record<Tab, BookingRow[]> = { upcoming: [], past: [], cancelled: [] };
    for (const b of bookings) {
      if (b.status === "cancelled") out.cancelled.push(b);
      else if (new Date(b.scheduled_at) >= now) out.upcoming.push(b);
      else out.past.push(b);
    }
    // Upcoming: soonest first. Past and cancelled: most recent first.
    out.past.reverse();
    out.cancelled.reverse();
    return out;
  }, [bookings]);

  // Links from the "Sot" page end in #b-<id>: open the right tab and scroll there.
  useEffect(() => {
    if (state !== "ready") return;
    const id = window.location.hash.match(/^#b-(.+)$/)?.[1];
    if (!id) return;
    const found = TABS.find((k) => groups[k].some((b) => b.id === id));
    if (!found) return;
    setTab(found);
    setTarget(id);
    requestAnimationFrame(() =>
      document.getElementById(`b-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  }, [state, groups]);

  const q = query.trim().toLowerCase();
  const visible = q
    ? groups[tab].filter((b) => {
        const p = patientOf(b);
        return p?.name.toLowerCase().includes(q) || p?.email.toLowerCase().includes(q);
      })
    : groups[tab];

  function saveNote(bookingId: string, text: string) {
    return (async () => {
      // Upsert by hand: update when a row exists, otherwise insert.
      const { data: existing, error } = await supabase
        .from("session_notes")
        .select("id")
        .eq("booking_id", bookingId)
        .maybeSingle();
      if (error) throw error;
      const res = existing
        ? await supabase.from("session_notes").update({ notes: text }).eq("booking_id", bookingId)
        : await supabase.from("session_notes").insert({ booking_id: bookingId, notes: text });
      if (res.error) throw res.error;
      setSessionNotes((prev) => ({ ...prev, [bookingId]: text }));
    })();
  }

  // A cancelled booking moves to the other tab, so its message is shown here.
  function setStatus(bookingId: string, status: string, message?: Notice) {
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? { ...b, status } : b)));
    if (message) setPageNotice(message);
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <header>
        <p className="mb-3 inline-flex items-center gap-2.5 text-sm font-semibold uppercase tracking-widest text-clay dark:text-apricot">
          <span className="h-2 w-2 rounded-full bg-apricot" aria-hidden="true" />
          {nav("bookings")}
        </p>
        <h1 className="text-display-md font-semibold">{t("title")}</h1>
      </header>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div
          role="group"
          aria-label={t("tabsLabel")}
          className="grid grid-cols-3 gap-1 rounded-full border border-line bg-white p-1 md:inline-grid md:w-auto dark:border-mist/10 dark:bg-mist/[0.04]"
        >
          {TABS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={tab === k}
              onClick={() => setTab(k)}
              className={`inline-flex min-h-[44px] min-w-0 flex-wrap items-center justify-center gap-x-1.5 rounded-full px-1.5 text-sm font-semibold leading-tight transition-colors xs:px-3 xs:text-[0.95rem] md:px-4 ${
                tab === k
                  ? "bg-night text-mist dark:bg-mist/15"
                  : "text-stone hover:text-ink dark:text-haze dark:hover:text-mist"
              }`}
            >
              {t(`tabs.${k}`)}
              {state === "ready" && (
                <span className={`tabular-nums ${tab === k ? "text-apricot" : "opacity-70"}`}>{groups[k].length}</span>
              )}
            </button>
          ))}
        </div>

        <label className="relative block md:w-72">
          <span className="sr-only">{t("search")}</span>
          <Search
            size={18}
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-stone dark:text-haze"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search")}
            className={`${INPUT} rounded-full pl-11`}
          />
        </label>
      </div>

      {pageNotice && (
        <div className="rounded-2xl bg-mint px-5 py-4 dark:bg-mist/[0.07]">
          <NoticeText notice={pageNotice} />
        </div>
      )}

      {state === "error" && (
        <p role="alert" className="rounded-2xl bg-clay/10 px-5 py-4 text-clay dark:text-apricot">
          {t("error")}
        </p>
      )}

      {state === "loading" && (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl bg-line/60 dark:bg-mist/[0.06]" />
          ))}
        </div>
      )}

      {state === "ready" &&
        (visible.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-5 py-6 text-stone dark:border-mist/15 dark:text-haze">
            {q ? t("noResults") : t(`empty.${tab}`)}
          </p>
        ) : (
          <div className="space-y-8">
            {groupByDay(visible).map(([date, list]) => (
              <section key={date}>
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-stone dark:text-haze">
                  <DayLabel date={date} />
                </h2>
                <ul className="space-y-3">
                  {list.map((b) => (
                    <BookingCard
                      key={b.id}
                      booking={b}
                      targeted={target === b.id}
                      existingNote={sessionNotes[b.id] ?? ""}
                      onSaveNote={saveNote}
                      onStatusChanged={setStatus}
                      onPatientDeleted={loadAll}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ))}
    </div>
  );
}

function groupByDay(list: BookingRow[]): [string, BookingRow[]][] {
  const map = new Map<string, BookingRow[]>();
  for (const b of list) {
    const d = utcToClinic(b.scheduled_at).date;
    map.set(d, [...(map.get(d) ?? []), b]);
  }
  return Array.from(map.entries());
}

function DayLabel({ date }: { date: string }) {
  const t = useTranslations("admin.bookings");
  const today = todayInClinic();
  const label = formatDateLabel(date, "sq");
  const rel =
    date === today ? t("today") : date === addDays(today, 1) ? t("tomorrow") : date === addDays(today, -1) ? t("yesterday") : null;
  const year = date.slice(0, 4) !== today.slice(0, 4) ? ` ${date.slice(0, 4)}` : "";
  return <>{rel ? `${rel} · ${label}` : `${label}${year}`}</>;
}

const STATUS_STYLES: Record<string, string> = {
  confirmed: "bg-mint text-pineDark dark:bg-mist/10 dark:text-mist",
  completed: "bg-line/70 text-stone dark:bg-mist/[0.06] dark:text-haze",
  cancelled: "bg-clay/10 text-clay dark:text-apricot",
  pending: "bg-apricot/20 text-clay dark:text-apricot",
};

function BookingCard({
  booking: b,
  targeted,
  existingNote,
  onSaveNote,
  onStatusChanged,
  onPatientDeleted,
}: {
  booking: BookingRow;
  targeted: boolean;
  existingNote: string;
  onSaveNote: (bookingId: string, text: string) => Promise<void>;
  onStatusChanged: (bookingId: string, status: string, message?: Notice) => void;
  onPatientDeleted: () => void;
}) {
  const t = useTranslations("admin.bookings");
  const l = useTranslations("admin.labels");
  const patient = patientOf(b);
  const hasThread = b.format === "chat" || b.format === "async";
  const [open, setOpen] = useState<"notes" | "messages" | "gdpr" | null>(null);

  // A link from "Sot" about a message thread opens the thread right away.
  useEffect(() => {
    if (targeted && hasThread) setOpen("messages");
  }, [targeted, hasThread]);

  const toggle = (k: "notes" | "messages" | "gdpr") => setOpen((cur) => (cur === k ? null : k));

  return (
    <li
      id={`b-${b.id}`}
      className={`scroll-mt-24 rounded-2xl border bg-white p-4 sm:p-5 dark:bg-mist/[0.04] ${
        targeted ? "border-apricot ring-2 ring-apricot/30" : "border-line dark:border-mist/10"
      } ${b.status === "cancelled" ? "opacity-75" : ""}`}
    >
      <div className="flex gap-4">
        <span className="w-14 shrink-0 pt-0.5 font-display text-xl font-semibold tabular-nums">
          {utcToClinic(b.scheduled_at).time}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 break-words font-semibold">{patient?.name ?? "—"}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLES[b.status] ?? STATUS_STYLES.pending}`}
            >
              {l(`status.${b.status}` as "status.confirmed")}
            </span>
          </div>
          <p className="mt-0.5 text-[0.95rem] text-stone dark:text-haze">
            {l(b.session_type as "individual")} · {l(b.format as "video")}
          </p>
          {patient && (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-0">
              <a
                href={`mailto:${patient.email}`}
                className="inline-flex min-h-[44px] min-w-0 max-w-full items-center gap-2 text-[0.95rem] text-pine hover:underline dark:text-apricot"
              >
                <Mail size={16} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{patient.email}</span>
              </a>
              {patient.phone && (
                <a
                  href={`tel:${patient.phone.replace(/\s+/g, "")}`}
                  className="inline-flex min-h-[44px] items-center gap-2 text-[0.95rem] text-pine hover:underline dark:text-apricot"
                >
                  <Phone size={16} className="shrink-0" aria-hidden="true" />
                  {patient.phone}
                </a>
              )}
            </div>
          )}
        </div>
      </div>

      {b.note && (
        <figure className="mt-3 rounded-xl bg-mint/50 px-4 py-3 dark:bg-mist/[0.05]">
          <figcaption className="mb-1 text-xs font-semibold uppercase tracking-wider text-stone dark:text-haze">
            {t("clientNote")}
          </figcaption>
          <blockquote className="whitespace-pre-line break-words leading-relaxed">{b.note}</blockquote>
        </figure>
      )}

      <BookingActions booking={b} onStatusChanged={onStatusChanged} />

      <div className="mt-3 flex flex-wrap gap-x-1 border-t border-line pt-2 dark:border-mist/10">
        <Disclosure
          icon={NotebookPen}
          label={existingNote ? t("notes.edit") : t("notes.add")}
          open={open === "notes"}
          onClick={() => toggle("notes")}
          controls={`notes-${b.id}`}
          dot={!!existingNote}
        />
        {hasThread && (
          <Disclosure
            icon={MessageSquare}
            label={t("messages.toggle")}
            open={open === "messages"}
            onClick={() => toggle("messages")}
            controls={`messages-${b.id}`}
          />
        )}
        {patient && (
          <Disclosure
            icon={ShieldCheck}
            label={t("gdpr.toggle")}
            open={open === "gdpr"}
            onClick={() => toggle("gdpr")}
            controls={`gdpr-${b.id}`}
          />
        )}
      </div>

      {open === "notes" && (
        <div id={`notes-${b.id}`}>
          <SessionNotes bookingId={b.id} existingNote={existingNote} onSave={onSaveNote} />
        </div>
      )}
      {open === "messages" && hasThread && (
        <div id={`messages-${b.id}`}>
          <MessageThread bookingId={b.id} />
        </div>
      )}
      {open === "gdpr" && patient && (
        <div id={`gdpr-${b.id}`}>
          <PatientDataActions patient={patient} onDeleted={onPatientDeleted} />
        </div>
      )}
    </li>
  );
}

function Disclosure({
  icon: Icon,
  label,
  open,
  onClick,
  controls,
  dot = false,
}: {
  icon: typeof Mail;
  label: string;
  open: boolean;
  onClick: () => void;
  controls: string;
  dot?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-controls={controls}
      className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-3 text-[0.95rem] font-medium transition-colors ${
        open
          ? "bg-mint text-pineDark dark:bg-mist/10 dark:text-mist"
          : "text-stone hover:bg-pine/5 hover:text-ink dark:text-haze dark:hover:bg-mist/10 dark:hover:text-mist"
      }`}
    >
      <Icon size={16} aria-hidden="true" />
      {label}
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-apricot" aria-hidden="true" />}
      <ChevronDown size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
    </button>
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

// Cancel / mark completed / resend confirmation. Cancelling asks for a second
// click instead of a browser confirm() dialog.
function BookingActions({
  booking: b,
  onStatusChanged,
}: {
  booking: BookingRow;
  onStatusChanged: (bookingId: string, status: string, message?: Notice) => void;
}) {
  const t = useTranslations("admin.bookings.actions");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const isFuture = new Date(b.scheduled_at) > new Date();
  if (b.status === "cancelled") return null;

  const canComplete = b.status === "confirmed" && !isFuture;
  const canResend = b.status === "confirmed" && isFuture;
  if (!canComplete && !canResend && !isFuture && !notice) return null;

  async function changeStatus(status: "cancelled" | "completed") {
    setBusy(true);
    setNotice(null);
    try {
      const res = await adminFetch(`/api/admin/bookings/${b.id}/status`, {
        method: "POST",
        body: JSON.stringify({ status }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ text: t("failed"), error: true });
        return;
      }
      onStatusChanged(
        b.id,
        status,
        status === "cancelled"
          ? { text: json.patientNotified ? t("cancelled") : t("cancelledNoEmail"), error: !json.patientNotified }
          : undefined
      );
    } catch {
      setNotice({ text: t("failed"), error: true });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  async function resend() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await adminFetch("/api/bookings/confirm", { method: "POST", body: JSON.stringify({ bookingId: b.id }) });
      setNotice(res.ok ? { text: t("resent") } : { text: t("resendFailed"), error: true });
    } catch {
      setNotice({ text: t("resendFailed"), error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2">
      {confirming ? (
        <div className="rounded-xl border border-clay/30 bg-clay/5 p-3">
          <p className="mb-2 text-[0.95rem] text-clay dark:text-apricot">{t("cancelConfirm")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => changeStatus("cancelled")} disabled={busy} className={BTN_DANGER}>
              {busy ? t("cancelling") : t("cancelYes")}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={BTN_OUTLINE}>
              {t("cancelNo")}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {canComplete && (
            <button type="button" onClick={() => changeStatus("completed")} disabled={busy} className={BTN_OUTLINE}>
              <CheckCircle2 size={16} aria-hidden="true" /> {t("complete")}
            </button>
          )}
          {canResend && (
            <button type="button" onClick={resend} disabled={busy} className={BTN_OUTLINE}>
              <MailCheck size={16} aria-hidden="true" /> {t("resend")}
            </button>
          )}
          {isFuture && (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={busy}
              className={`${BTN} border border-clay/30 text-clay hover:bg-clay/5 dark:text-apricot`}
            >
              <XCircle size={16} aria-hidden="true" /> {t("cancel")}
            </button>
          )}
        </div>
      )}
      <NoticeText notice={notice} />
    </div>
  );
}

function SessionNotes({
  bookingId,
  existingNote,
  onSave,
}: {
  bookingId: string;
  existingNote: string;
  onSave: (bookingId: string, text: string) => Promise<void>;
}) {
  const t = useTranslations("admin.bookings.notes");
  const [draft, setDraft] = useState(existingNote);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  async function save() {
    setSaving(true);
    setNotice(null);
    try {
      await onSave(bookingId, draft);
      setNotice({ text: t("saved") });
      setTimeout(() => setNotice(null), 2000);
    } catch {
      setNotice({ text: t("failed"), error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-3 space-y-3">
      <label htmlFor={`note-${bookingId}`} className="sr-only">
        {t("label")}
      </label>
      <textarea
        id={`note-${bookingId}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={t("placeholder")}
        rows={4}
        className={`${INPUT} min-h-[112px] resize-y leading-relaxed`}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={saving || draft === existingNote} className={BTN_PRIMARY}>
          {saving ? t("saving") : t("save")}
        </button>
        <NoticeText notice={notice} />
      </div>
    </div>
  );
}

interface Message {
  id: string;
  sender: "patient" | "psychologist";
  content: string;
  sent_at: string;
}

function MessageThread({ bookingId }: { bookingId: string }) {
  const t = useTranslations("admin.bookings.messages");
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const listRef = useRef<HTMLDivElement>(null);

  async function load() {
    const { data } = await supabase
      .from("messages")
      .select("id, sender, content, sent_at")
      .eq("booking_id", bookingId)
      .order("sent_at", { ascending: true });
    if (data) setMessages(data as Message[]);
  }

  useEffect(() => {
    load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId]);

  // Keep the newest message in view.
  const count = messages?.length ?? 0;
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [count]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const content = draft.trim();
    if (!content) return;
    setSending(true);
    setNotice(null);
    const { error } = await supabase.from("messages").insert({ booking_id: bookingId, sender: "psychologist", content });
    setSending(false);
    if (error) {
      setNotice({ text: t("failed"), error: true });
      return;
    }
    adminFetch("/api/bookings/notify-patient-message", {
      method: "POST",
      body: JSON.stringify({ bookingId }),
    }).catch((err) => console.error("Failed to notify patient:", err));
    setDraft("");
    load();
  }

  return (
    <div className="mt-3 rounded-xl border border-line p-3 sm:p-4 dark:border-mist/10">
      <div ref={listRef} className="mb-3 max-h-72 space-y-2 overflow-y-auto overscroll-contain" aria-live="polite">
        {messages === null ? (
          <div className="h-12 animate-pulse rounded-xl bg-line/60 dark:bg-mist/[0.06]" />
        ) : messages.length === 0 ? (
          <p className="text-[0.95rem] text-stone dark:text-haze">{t("empty")}</p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`flex ${m.sender === "psychologist" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] whitespace-pre-line break-words rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                  m.sender === "psychologist"
                    ? "rounded-br-md bg-pine text-white dark:bg-apricot dark:text-ink"
                    : "rounded-bl-md bg-mint text-ink dark:bg-mist/10 dark:text-mist"
                }`}
              >
                {m.content}
                <span className="mt-1 block text-right text-xs opacity-70">{utcToClinic(m.sent_at).time}</span>
              </div>
            </div>
          ))
        )}
      </div>
      <form onSubmit={send} className="flex items-end gap-2">
        <label htmlFor={`reply-${bookingId}`} className="sr-only">
          {t("label")}
        </label>
        <input
          id={`reply-${bookingId}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t("placeholder")}
          className={`${INPUT} min-w-0 flex-1 rounded-full`}
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          aria-label={t("send")}
          className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-pine text-white transition-colors hover:bg-pineDark disabled:opacity-40 dark:bg-apricot dark:text-ink"
        >
          <Send size={18} aria-hidden="true" />
        </button>
      </form>
      <div className="mt-2">
        <NoticeText notice={notice} />
      </div>
    </div>
  );
}

// GDPR tools for this booking's patient: download everything stored about
// them (access / portability), or erase them for good (erasure). Erasing
// removes all of the patient's bookings, so their email must be typed first.
function PatientDataActions({ patient, onDeleted }: { patient: Patient; onDeleted: () => void }) {
  const t = useTranslations("admin.bookings.gdpr");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  async function exportData() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await adminFetch(`/api/admin/patients/${patient.id}/export`);
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `patient-data-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice({ text: t("exported") });
    } catch {
      setNotice({ text: t("exportFailed"), error: true });
    } finally {
      setBusy(false);
    }
  }

  async function erase() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await adminFetch(`/api/admin/patients/${patient.id}`, {
        method: "DELETE",
        body: JSON.stringify({ confirmEmail }),
      });
      if (!res.ok) {
        setNotice({ text: res.status === 400 ? t("mismatch") : t("deleteFailed"), error: true });
        return;
      }
      onDeleted();
    } catch {
      setNotice({ text: t("deleteFailed"), error: true });
    } finally {
      setBusy(false);
    }
  }

  const matches = confirmEmail.trim().toLowerCase() === patient.email.trim().toLowerCase();

  return (
    <div className="mt-3 space-y-3">
      <div className="rounded-xl border border-line p-4 dark:border-mist/10">
        <h3 className="font-semibold">{t("exportTitle")}</h3>
        <p className="mb-3 mt-1 text-[0.95rem] text-stone dark:text-haze">{t("exportText")}</p>
        <button type="button" onClick={exportData} disabled={busy} className={BTN_OUTLINE}>
          <Download size={16} aria-hidden="true" /> {t("export")}
        </button>
      </div>
      <div className="rounded-xl border border-clay/30 p-4">
        <h3 className="font-semibold text-clay dark:text-apricot">{t("deleteTitle")}</h3>
        <p className="mb-3 mt-1 text-[0.95rem] text-stone dark:text-haze">{t("deleteText", { name: patient.name })}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="min-w-0 flex-1">
            <span className="sr-only">{t("confirmLabel")}</span>
            <input
              type="email"
              autoComplete="off"
              value={confirmEmail}
              onChange={(e) => setConfirmEmail(e.target.value)}
              placeholder={patient.email}
              className={`${INPUT} focus:border-clay focus:ring-clay/15 dark:focus:border-clay`}
            />
          </label>
          <button type="button" onClick={erase} disabled={busy || !matches} className={`${BTN_DANGER} shrink-0`}>
            <Trash2 size={16} aria-hidden="true" /> {busy ? t("deleting") : t("delete")}
          </button>
        </div>
      </div>
      <NoticeText notice={notice} />
    </div>
  );
}
