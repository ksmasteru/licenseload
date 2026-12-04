import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "../lib/api";
import type { License, StudiesView, Study } from "../lib/types";
import { addDays, fmtDate, licenseColor, plural, todayISO } from "../lib/format";
import { studyWeeks, weekOf, weeksBetween } from "../lib/weeks";
import { Empty, ErrorNote, Loading, PanelHead } from "../components/ui";

const CW = 36;
const LANE = 30;

interface Placed { s: Study; weeks: string[]; left: number; width: number; label: string; inside: boolean; lane: number }

export default function TeamPage() {
  const studies = useQuery({ queryKey: ["studies"], queryFn: async () => (await api.get<StudiesView>("/api/studies")).data });
  const licenses = useQuery({ queryKey: ["licenses"], queryFn: async () => (await api.get<License[]>("/api/licenses")).data });
  const [pick, setPick] = useState<Study | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const layout = useMemo(() => {
    const list = (studies.data?.studies ?? []).map((s) => ({ s, weeks: studyWeeks(s.start, s.finish) })).filter((x) => x.weeks.length);
    if (!list.length) return null;
    const first = list.reduce((m, x) => (x.weeks[0] < m ? x.weeks[0] : m), list[0].weeks[0]);
    const last = list.reduce((m, x) => (x.weeks[x.weeks.length - 1] > m ? x.weeks[x.weeks.length - 1] : m), list[0].weeks[0]);
    const weeks = weeksBetween(first, last);
    const idx = new Map(weeks.map((w, i) => [w, i]));
    const groups = new Map<string, { name: string; items: typeof list }>();
    for (const x of list) {
      const key = x.s.engineer?.trim() || "";
      if (!groups.has(key)) groups.set(key, { name: key || "No engineer given", items: [] });
      groups.get(key)!.items.push(x);
    }
    const rows = [...groups.entries()]
      .sort(([a, ga], [b, gb]) => Number(a === "") - Number(b === "") || gb.items.length - ga.items.length || ga.name.localeCompare(gb.name))
      .map(([, g]) => {
        const laneEnds: number[] = [];
        const placed: Placed[] = [...g.items].sort((a, b) => a.weeks[0].localeCompare(b.weeks[0])).map(({ s, weeks: sw }) => {
          const left = idx.get(sw[0])! * CW + 2;
          const width = sw.length * CW - 4;
          const label = s.pump || s.label || s.ref;
          const labelW = label.length * 6.8 + 16;
          const inside = labelW <= width;
          const extent = left + (inside ? width : width + 8 + labelW);
          let lane = laneEnds.findIndex((e) => e + 4 <= left);
          if (lane === -1) {
            lane = laneEnds.length;
            laneEnds.push(0);
          }
          laneEnds[lane] = extent;
          return { s, weeks: sw, left, width, label, inside, lane };
        });
        const perWeek = new Map<string, number>();
        g.items.forEach((x) => x.weeks.forEach((w) => perWeek.set(w, (perWeek.get(w) ?? 0) + 1)));
        const clash = [...perWeek.entries()].filter(([, n]) => n > 1).map(([w]) => w);
        return { name: g.name, placed, lanes: Math.max(1, laneEnds.length), clash, count: g.items.length };
      });
    return { weeks, idx, rows };
  }, [studies.data]);

  // Open on the most recent weeks, where today's work is.
  useEffect(() => {
    const el = scroller.current;
    if (el && layout) el.scrollLeft = el.scrollWidth;
  }, [layout]);

  if (studies.isLoading) return <Loading />;
  if (studies.error) return <ErrorNote message={errorMessage(studies.error)} />;
  if (!layout) return <Empty title="No studies with dates">Upload the planning workbook and match its start date column to place studies on the timeline.</Empty>;

  const licIndex = new Map((licenses.data ?? []).map((l, i) => [l.code, i]));
  const licName = new Map((licenses.data ?? []).map((l) => [l.code, l.name]));
  const { weeks, idx, rows } = layout;
  const totalW = weeks.length * CW;
  const today = todayISO();
  const ti = idx.get(weekOf(today));
  const lastEnd = addDays(weeks[weeks.length - 1], 6);

  return (
    <>
      <h1 className="finding" style={{ fontSize: "clamp(24px,3.4vw,32px)" }}>Who is on which pump, week by week</h1>
      <p className="text-muted mt-1.5">Each bar is a planned study, coloured by the license it needs. Select a bar to see its details.</p>
      {today > lastEnd && <p className="basis">The last planned week ends {fmtDate(lastEnd)}. Upload the current workbook to see this week.</p>}
      <div className="flex flex-wrap gap-x-[18px] gap-y-1.5 text-[12.5px] text-muted mt-4 mb-2.5">
        {(licenses.data ?? []).filter((l) => (studies.data?.studies ?? []).some((s) => s.licenses.includes(l.code))).map((l) => (
          <span key={l.code} className="inline-flex items-center gap-1.5"><i className="w-3.5 h-2.5 inline-block" style={{ background: licenseColor(licIndex.get(l.code) ?? -1) }} />{l.name}</span>
        ))}
        <span className="inline-flex items-center gap-1.5"><i className="w-3.5 h-2.5 inline-block border-[1.5px] border-dashed border-line-strong" />No license given</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-3.5 h-[3px] inline-block bg-alert" />Engineer has 2 or more studies that week</span>
      </div>
      <div ref={scroller} className="panel overflow-x-auto">
        <div className="grid w-max" style={{ gridTemplateColumns: `clamp(118px, 28vw, 180px) max-content` }}>
          <div className="sticky left-0 z-[3] bg-panel border-r border-b border-line-strong px-3 py-2.5 text-muted text-[12.5px]">Engineer</div>
          <div className="relative h-[34px] border-b border-line-strong" style={{ width: totalW }}>
            {weeks.map((w, i) =>
              i === 0 || w.slice(0, 7) !== weeks[i - 1].slice(0, 7) ? (
                <span key={w} className="absolute top-[9px] h-6 pl-1 border-l border-line-strong text-[11.5px] text-muted whitespace-nowrap" style={{ left: i * CW }}>
                  {new Date(`${w}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC", ...(i === 0 || w.slice(5, 7) === "01" ? { year: "numeric" } : {}) })}
                </span>
              ) : null,
            )}
          </div>
          {rows.map((r) => (
            <Row key={r.name} r={r} weeks={weeks} idx={idx} totalW={totalW} ti={ti} licIndex={licIndex} licName={licName} pick={pick} onPick={setPick} />
          ))}
        </div>
      </div>
      {pick && <StudyDetails s={pick} licName={licName} onClose={() => setPick(null)} />}
    </>
  );
}

function Row({ r, weeks, idx, totalW, ti, licIndex, licName, pick, onPick }: {
  r: { name: string; placed: Placed[]; lanes: number; clash: string[]; count: number };
  weeks: string[]; idx: Map<string, number>; totalW: number; ti: number | undefined;
  licIndex: Map<string, number>; licName: Map<string, string>; pick: Study | null; onPick: (s: Study) => void;
}) {
  const h = r.lanes * LANE + 10;
  return (
    <>
      <div className="sticky left-0 z-[3] bg-panel border-r border-b border-line px-3 py-2 font-semibold text-sm leading-tight">
        {r.name}
        <small className="block text-muted font-normal text-[12.5px] mt-0.5">
          {plural(r.count, "study", "studies")}{r.clash.length ? `, ${plural(r.clash.length, "week")} with 2 or more` : ""}
        </small>
      </div>
      <div className="relative border-b border-line" style={{ minHeight: h, width: totalW }}>
        {weeks.map((w, i) => (
          <i key={w} className={`absolute inset-y-0 border-l ${i && w.slice(0, 7) !== weeks[i - 1].slice(0, 7) ? "border-line-strong" : "border-line opacity-60"}`} style={{ left: i * CW }} />
        ))}
        {ti !== undefined && <i className="absolute inset-y-0 border-l-2 border-alert z-[1]" style={{ left: ti * CW }} title="This week" />}
        {r.clash.map((w) => (
          <i key={w} className="absolute bottom-0 h-[3px] bg-alert" style={{ left: (idx.get(w) ?? 0) * CW, width: CW }} />
        ))}
        {r.placed.map((p) => {
          const lic = p.s.licenses[0];
          const color = lic ? `var(--lic-${(licIndex.get(lic) ?? 6) < 6 ? (licIndex.get(lic) ?? 0) + 1 : "x"})` : "transparent";
          const desc = `${p.s.ref}: ${p.label}. ${p.s.licenses.length ? p.s.licenses.map((c) => licName.get(c) ?? c).join(", ") : "No license given"}. ${fmtDate(p.weeks[0])} to ${fmtDate(addDays(p.weeks[p.weeks.length - 1], 6))}.`;
          return (
            <button
              key={p.s.id}
              type="button"
              onClick={() => onPick(p.s)}
              title={desc}
              aria-label={desc}
              className={`absolute h-6 rounded text-xs font-semibold leading-6 text-left z-[2] cursor-pointer ${lic ? "text-on-accent" : "border-[1.5px] border-dashed border-line-strong text-ink leading-[21px]"} ${p.inside ? "px-[7px] overflow-hidden text-ellipsis whitespace-nowrap" : ""} ${pick?.id === p.s.id ? "ring-2 ring-ink ring-offset-2 ring-offset-panel" : ""}`}
              style={{ left: p.left, top: 5 + p.lane * LANE, width: p.width, background: color }}
            >
              {p.inside ? p.label : <span className="absolute left-[calc(100%+6px)] top-0 text-ink font-medium whitespace-nowrap">{p.label}</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}

function StudyDetails({ s, licName, onClose }: { s: Study; licName: Map<string, string>; onClose: () => void }) {
  const weeks = studyWeeks(s.start, s.finish);
  const rows: [string, string][] = [
    ["Study", s.ref + (s.label && s.label !== s.pump ? `, ${s.label}` : "")],
    ["Pump", s.pump ? `${s.pump}${s.pumpId ? ` (${s.pumpId})` : ""}` : "Not given"],
    ["Study type", s.category ?? ""],
    ["Engineer", s.engineer || "Not given"],
    ["License", s.licenses.length ? s.licenses.map((c) => licName.get(c) ?? c).join(", ") : "Not given"],
    ["Planned", weeks.length ? `${fmtDate(weeks[0])} to ${fmtDate(addDays(weeks[weeks.length - 1], 6))} (${plural(weeks.length, "week")})` : ""],
    ["Effort", s.effortDays === null ? "Not given" : `${s.effortDays} working days`],
    ["Status", s.status ?? ""],
    ["Due", fmtDate(s.due)],
    ...Object.entries(s.extras),
  ];
  return (
    <div className="panel mt-3.5">
      <PanelHead title={s.pump || s.label || s.ref} sub={`Row ${s.rowNumber} of the sheet`}>
        <button type="button" className="btn btn-quiet" onClick={onClose}>Close</button>
      </PanelHead>
      <dl className="grid grid-cols-1 sm:grid-cols-[max-content_1fr] gap-x-[18px] gap-y-1.5 px-4 py-3.5 text-sm">
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="[overflow-wrap:anywhere]">{v}</dd>
          </div>
        ))}
      </dl>
      {s.issues.length > 0 && <p className="px-4 pb-3.5">{s.issues.map((i) => <span key={i} className="flag flag-meh">{i}</span>)}</p>}
    </div>
  );
}
