import { useEffect, useRef, useState } from "react";
import type { LicenseLoad } from "../lib/types";
import { fmtDate, fmtDays, plural } from "../lib/format";

interface Props {
  load: LicenseLoad;
  weeks: string[];
  id: string;
  selected?: string | null;
  onSelect?: (week: string) => void;
}

/**
 * Weekly planned effort for one license. Bars show working days; the part above the seats' capacity is hatched.
 * The strip under the axis marks weeks with studies, in amber when more studies than seats share the week.
 */
export default function LoadChart({ load, weeks, id, selected, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(280, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 150, top = 16, axis = 22, stripH = 6, gap = 6, left = 30, right = 10;
  const plotH = H - top - axis - stripH - gap;
  const n = Math.max(1, weeks.length);
  const cw = (width - left - right) / n;
  const bw = Math.max(1.5, Math.min(cw * 0.74, 26));
  const cap = load.capacityDays;
  const maxDays = Math.max(0, ...load.cells.filter((c) => weeks.includes(c.week)).map((c) => c.days));
  const yMax = Math.max(cap ? cap * 1.45 : 0, maxDays * 1.12, 1);
  const y = (v: number) => top + plotH - (v / yMax) * plotH;
  const base = top + plotH;
  const cells = new Map(load.cells.map((c) => [c.week, c]));
  const months: { i: number; label: string }[] = [];
  weeks.forEach((w, i) => {
    if (i === 0 || w.slice(0, 7) !== weeks[i - 1].slice(0, 7)) {
      const d = new Date(`${w}T00:00:00Z`);
      const opts: Intl.DateTimeFormatOptions = { month: "short", timeZone: "UTC", ...(i === 0 || w.slice(5, 7) === "01" ? { year: "2-digit" } : {}) };
      months.push({ i, label: d.toLocaleDateString("en-GB", opts) });
    }
  });

  return (
    <div ref={box} className="relative mt-1">
      <svg viewBox={`0 0 ${width} ${H}`} width="100%" role="img" aria-label={`Weekly planned load for ${load.name}`} className="block overflow-visible">
        <defs>
          <pattern id={`hatch-${id}`} patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)">
            <rect width="2" height="5" style={{ fill: "var(--alert)" }} />
          </pattern>
        </defs>
        <line x1={left} x2={width - right} y1={base} y2={base} style={{ stroke: "var(--line-strong)" }} />
        <text x={left - 6} y={base + 4} textAnchor="end" className="fill-muted text-[11px]">0</text>
        {months.map(({ i, label }) => (
          <g key={i}>
            <line x1={left + i * cw} x2={left + i * cw} y1={base + stripH + gap - 2} y2={H - 18} style={{ stroke: "var(--line-strong)" }} />
            {(cw * 3 > 34 || i === 0 || Number(weeks[i].slice(5, 7)) % 2 === 1) && (
              <text x={left + i * cw} y={H - 6} className="fill-muted text-[11px]">{label}</text>
            )}
          </g>
        ))}
        {weeks.map((w, i) => {
          const c = cells.get(w);
          if (!c) return null;
          const x0 = left + i * cw;
          const xb = x0 + (cw - bw) / 2;
          const crowded = load.seats !== null && c.count > load.seats;
          return (
            <g key={w}>
              {c.days > 0 && cap !== null && c.days > cap ? (
                <>
                  <rect x={xb} y={y(cap)} width={bw} height={base - y(cap)} style={{ fill: "var(--flow)" }} />
                  <rect x={xb} y={y(c.days)} width={bw} height={y(cap) - y(c.days)} style={{ fill: `url(#hatch-${id})`, stroke: "var(--alert)" }} />
                </>
              ) : c.days > 0 ? (
                <rect x={xb} y={y(c.days)} width={bw} height={base - y(c.days)} style={{ fill: "var(--flow)" }} />
              ) : null}
              {c.unknown > 0 && <circle cx={x0 + cw / 2} cy={base - 6} r={3.5} style={{ fill: "var(--panel)", stroke: "var(--muted)", strokeWidth: 1.5 }} />}
              <rect x={xb} y={base + gap / 2} width={bw} height={stripH} rx={1} style={{ fill: crowded ? "var(--warn)" : "var(--line-strong)" }} />
            </g>
          );
        })}
        {cap !== null && (
          <>
            <line x1={left} x2={width - right} y1={y(cap)} y2={y(cap)} style={{ stroke: "var(--ink)", strokeWidth: 1.5, strokeDasharray: "5 4" }} />
            <text x={left + 4} y={y(cap) - 5} className="fill-ink text-[11px] font-semibold" style={{ paintOrder: "stroke", stroke: "var(--paper)", strokeWidth: 4 }}>
              {fmtDays(cap)} days a week with {plural(load.seats ?? 0, "seat")}
            </text>
          </>
        )}
        {weeks.map((w, i) => (
          <rect
            key={`hit-${w}`}
            x={left + i * cw}
            y={top - 6}
            width={cw}
            height={plotH + stripH + gap + 6}
            className={`cursor-pointer ${selected === w ? "fill-ink/10" : "fill-transparent hover:fill-ink/5"}`}
            style={selected === w ? { stroke: "var(--ink)", strokeWidth: 1.5 } : undefined}
            onClick={() => onSelect?.(w)}
          >
            <title>{`Week of ${fmtDate(w)}`}</title>
          </rect>
        ))}
      </svg>
    </div>
  );
}

export function ChartLegend() {
  return (
    <div className="flex flex-wrap gap-x-[18px] gap-y-1.5 text-[12.5px] text-muted mt-3.5">
      <span className="inline-flex items-center gap-1.5"><i className="w-3.5 h-2.5 inline-block bg-flow" />Planned effort, working days per week</span>
      <span className="inline-flex items-center gap-1.5">
        <i className="w-3.5 h-2.5 inline-block outline outline-1 outline-alert" style={{ background: "repeating-linear-gradient(135deg, var(--alert) 0 2px, transparent 2px 4px)" }} />
        Effort above what the seats can give
      </span>
      <span className="inline-flex items-center gap-1.5"><i className="w-4 inline-block border-t-2 border-dashed border-ink" />Seat capacity</span>
      <span className="inline-flex items-center gap-1.5"><i className="w-3.5 h-[5px] inline-block bg-line-strong" />Weeks with studies</span>
      <span className="inline-flex items-center gap-1.5"><i className="w-3.5 h-[5px] inline-block bg-warn" />More studies than seats</span>
      <span className="inline-flex items-center gap-1.5">
        <svg width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
        Study with no effort
      </span>
    </div>
  );
}
