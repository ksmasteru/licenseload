const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const shortFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const stampFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const asDate = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);

/** 12 Jan 2026, for plan dates (yyyy-mm-dd). */
export const fmtDate = (iso: string | null | undefined) => (iso ? dateFmt.format(asDate(iso)) : "");
export const fmtShort = (iso: string | null | undefined) => (iso ? shortFmt.format(asDate(iso)) : "");
/** 14:05 local time, for board events. */
export const fmtTime = (iso: string) => timeFmt.format(new Date(iso));
export const fmtStamp = (iso: string) => stampFmt.format(new Date(iso));

export function fmtDuration(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h} h${r ? ` ${r} min` : ""}` : `${r} min`;
}

export const fmtDays = (v: number) =>
  (Math.round(v * 10) / 10).toLocaleString("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const addDays = (iso: string, n: number) => {
  const d = asDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Stable colour per license, by its position in the license list. */
export const licenseColor = (index: number) => (index >= 0 && index < 6 ? `var(--lic-${index + 1})` : "var(--lic-x)");
