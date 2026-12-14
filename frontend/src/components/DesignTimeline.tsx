import { useMemo } from "react";
import type { Design } from "../lib/types";
import { fmtDate } from "../lib/format";
import { HEALTH } from "../lib/designs";

const DAY = 86_400_000;
const t = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });

/**
 * Two bars per design, as in the tracker's Timeline sheet: grey = planned; below it, what really happened.
 * Blue = inside the plan, orange-red = after the planned finish, amber = before the planned start. A lighter bar
 * after today is the forecast. The number at the end of a late bar is the days past the planned finish.
 */
export default function DesignTimeline({ designs, today, onOpen }: { designs: Design[]; today: string; onOpen: (id: number) => void }) {
  const now = t(today);
  const { start, end, months } = useMemo(() => {
    const ds: number[] = [now];
    designs.forEach((d) => [d.plannedStart, d.plannedFinish, d.actualStart, d.actualFinish, d.forecastFinish].forEach((x) => x && ds.push(t(x))));
    let s = Math.min(...ds);
    let e = Math.max(...ds) + 45 * DAY; // room after the last bar for its "+N d" label
    s = Math.max(s, now - 540 * DAY); // keep at most 18 months of history visible
    e = Math.max(e, now + 30 * DAY);
    const first = new Date(s);
    const m: number[] = [];
    for (let d = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1); d < e; ) {
      m.push(d);
      const x = new Date(d);
      d = Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 1);
    }
    return { start: s, end: e, months: m };
  }, [designs, now]);
  const span = end - start;
  const x = (ms: number) => `${Math.max(0, Math.min(100, ((ms - start) / span) * 100))}%`;
  const w = (a: number, b: number) => `${Math.max(0.25, ((Math.min(b, end) - Math.max(a, start)) / span) * 100)}%`;

  return (
    <div className="panel overflow-x-auto">
      <div className="min-w-[860px]">
        <div className="flex flex-wrap gap-4 px-4 pt-3 pb-2 text-[12.5px] text-muted">
          <span className="flex items-center gap-1.5"><i className="block w-5 h-2 rounded-sm" style={{ background: "var(--plan-bar)" }} />Planned</span>
          <span className="flex items-center gap-1.5"><i className="block w-5 h-2 rounded-sm bg-flow" />Actual, within plan</span>
          <span className="flex items-center gap-1.5"><i className="block w-5 h-2 rounded-sm bg-alert" />After the planned finish</span>
          <span className="flex items-center gap-1.5"><i className="block w-5 h-2 rounded-sm bg-warn" />Before the planned start</span>
          <span className="flex items-center gap-1.5"><i className="block w-5 h-2 rounded-sm bg-flow opacity-35" />Forecast</span>
        </div>
        <div className="grid grid-cols-[230px_1fr] border-t border-line">
          <div className="px-3 py-1.5 text-[12.5px] text-muted font-semibold border-b border-line">Design</div>
          <div className="relative h-7 border-b border-line">
            {months.map((m, i) => (
              // January shows only its year, which fits the month's width; the first month also names its year.
              <span key={m} className={`absolute top-1.5 text-[11.5px] pl-1 border-l border-line h-full whitespace-nowrap ${new Date(m).getUTCMonth() === 0 ? "text-ink font-semibold" : "text-muted"}`} style={{ left: x(m) }}>
                {new Date(m).getUTCMonth() === 0 ? new Date(m).getUTCFullYear() : `${monthFmt.format(m)}${i === 0 ? ` ${new Date(m).getUTCFullYear()}` : ""}`}
              </span>
            ))}
          </div>
          {designs.map((d) => {
            const ps = d.plannedStart ? t(d.plannedStart) : null;
            const pf = d.plannedFinish ? t(d.plannedFinish) : null;
            const as = d.actualStart ? t(d.actualStart) : null;
            const done = d.actualFinish ? t(d.actualFinish) : null;
            const actualEnd = done ?? (as != null ? Math.max(as, now) : null);
            const fc = !done && d.forecastFinish ? t(d.forecastFinish) : null;
            const lateTo = done ?? Math.max(now, fc ?? 0);
            return (
              <div key={d.id} className="contents">
                <button type="button" onClick={() => onOpen(d.id)}
                  className="text-left px-3 py-1 border-b border-line hover:bg-chip text-[13px] leading-tight min-w-0">
                  <b className="font-semibold">{d.code}</b> <span className="truncate">{d.model}</span>
                  <span className="block text-muted text-[12px] truncate">{d.lead ?? "No lead"} · <span className={HEALTH[d.health].cls.includes("bad") ? "text-alert" : ""}>{HEALTH[d.health].label}</span></span>
                </button>
                <div className="relative border-b border-line h-[42px]"
                  title={`${d.code} ${d.model}\nPlanned ${fmtDate(d.plannedStart)} to ${fmtDate(d.plannedFinish)}\n${d.actualStart ? `Started ${fmtDate(d.actualStart)}` : "Not started"}${d.actualFinish ? `, released ${fmtDate(d.actualFinish)}` : d.forecastFinish ? `, forecast ${fmtDate(d.forecastFinish)}` : ""}`}>
                  {months.map((m) => <i key={m} className="absolute inset-y-0 border-l border-line opacity-60" style={{ left: x(m) }} />)}
                  <i className="absolute inset-y-0 w-0.5 bg-ink opacity-50" style={{ left: x(now) }} aria-hidden />
                  {ps != null && pf != null && (
                    <i className="absolute top-[9px] h-2 rounded-sm" style={{ left: x(ps), width: w(ps, pf + DAY), background: "var(--plan-bar)" }} />
                  )}
                  {as != null && actualEnd != null && (
                    <>
                      <i className="absolute top-[23px] h-2 rounded-sm bg-flow" style={{ left: x(as), width: w(as, actualEnd + DAY) }} />
                      {ps != null && as < ps && <i className="absolute top-[23px] h-2 rounded-l-sm bg-warn" style={{ left: x(as), width: w(as, Math.min(ps, actualEnd)) }} />}
                      {pf != null && actualEnd > pf && <i className="absolute top-[23px] h-2 rounded-r-sm bg-alert" style={{ left: x(Math.max(pf + DAY, as)), width: w(Math.max(pf + DAY, as), actualEnd + DAY) }} />}
                    </>
                  )}
                  {fc != null && fc > Math.max(now, as ?? now) && (
                    <i className="absolute top-[23px] h-2 rounded-r-sm bg-flow opacity-35" style={{ left: x(Math.max(now, as ?? now) + DAY), width: w(Math.max(now, as ?? now) + DAY, fc + DAY) }} />
                  )}
                  {d.daysLate > 0 && pf != null && (
                    <span className="absolute top-[19px] text-[11.5px] text-ink pl-1 whitespace-nowrap" style={{ left: x(Math.max(lateTo, pf) + DAY) }}>+{d.daysLate} d</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
