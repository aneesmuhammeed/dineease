const TZ = "Asia/Kolkata";

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const shortDateFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short" });
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: TZ,
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const weekdayFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, weekday: "short" });

/** YYYY-MM-DD in India time. */
export const istDay = (v: string | number | Date) => dayFmt.format(new Date(v));
export const todayIst = () => istDay(new Date());
export const fmtDate = (v: string | Date) => shortDateFmt.format(new Date(v));
export const fmtDateTime = (v: string | Date) => dateTimeFmt.format(new Date(v));
export const fmtWeekday = (v: string | Date) => weekdayFmt.format(new Date(v));

const hourFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" });
/** 0-23, India time. */
export const istHour = (v: string | Date) => Number(hourFmt.format(new Date(v))) % 24;

/** "17:30" -> "5:30 PM" */
export function fmtClock(t: string | null): string | null {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return t;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

export const rupee = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

export function ago(v: string | Date | null): string {
  if (!v) return "never";
  const s = Math.max(0, Math.round((Date.now() - new Date(v).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.floor(h / 24)} d ago`;
}

/** The bot stores full WhatsApp IDs ("9180...@s.whatsapp.net", "2627...@lid") or bare digits. */
export function parseJid(jid: string): { id: string; kind: "phone" | "lid" } {
  const [id, server = ""] = jid.split("@");
  return { id, kind: server === "lid" ? "lid" : "phone" };
}

export function prettyNumber(jid: string): string {
  const { id, kind } = parseJid(jid);
  return kind === "lid" ? id : `+${id}`;
}

export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function csvCell(v: string | number | null | undefined): string {
  let s = v == null ? "" : String(v);
  // Neutralise spreadsheet formulas: food names come from a third-party portal.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}
