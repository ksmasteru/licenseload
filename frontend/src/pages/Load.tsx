import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, errorMessage } from "../lib/api";
import type { LicenseLoad, LoadView } from "../lib/types";
import { addDays, fmtDate, fmtDays, fmtShort, licenseColor, plural } from "../lib/format";
import LoadChart, { ChartLegend } from "../components/LoadChart";
import { Empty, ErrorNote, Loading, PanelHead } from "../components/ui";

export default function LoadPage() {
  const q = useQuery({ queryKey: ["load"], queryFn: async () => (await api.get<LoadView>("/api/analytics/load")).data });
  const [selected, setSelected] = useState<{ code: string; week: string } | null>(null);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorNote message={errorMessage(q.error)} />;
  const { load, importBatch } = q.data;
  if (!importBatch) {
    return (
      <Empty title="No planning workbook yet">
        Upload the planning Excel on the <Link className="text-flow underline" to="/data">Data</Link> page to see planned load per license.
      </Empty>
    );
  }
  const known = load.licenses.filter((l) => l.capacityDays !== null && l.studyCount > 0);
  const byOver = [...known].sort((a, b) => b.overWeeks.length - a.overWeeks.length || b.overlapWeeks.length - a.overlapWeeks.length);
  const worst = byOver[0];
  let title = "No license was overbooked in the planned weeks.";
  let alert = false;
  const subs: string[] = [];
  if (worst && worst.overWeeks.length) {
    alert = true;
    title = `${worst.name} was overbooked in ${plural(worst.overWeeks.length, "week")}.`;
    subs.push(`Planned effort needed more working days than ${plural(worst.seats ?? 0, "seat")} can give in those weeks.`);
    const others = byOver.slice(1).filter((b) => b.overWeeks.length);
    if (others.length) subs.push(others.map((b) => `${b.name} was overbooked in ${plural(b.overWeeks.length, "week")}`).join("; ") + ".");
  } else if (worst && worst.overlapWeeks.length) {
    title = `${worst.name} had more studies than seats in ${plural(worst.overlapWeeks.length, "week")}.`;
    subs.push("The planned effort still fit in those weeks, so these are possible clashes rather than confirmed shortages.");
  } else if (!known.length) {
    title = "License load cannot be worked out yet.";
    subs.push("Set the number of seats for each license on the Settings page.");
  }
  const missingEffort = load.licenses.reduce((n, l) => n + l.unknownEffort, 0);
  const gaps = [
    missingEffort ? `${plural(missingEffort, "study", "studies")} on a license have no effort, so their load is unknown` : "",
    q.data.studiesWithoutLicense === 1 ? "1 study names no license and is left out"
      : q.data.studiesWithoutLicense ? `${q.data.studiesWithoutLicense} studies name no license and are left out` : "",
  ].filter(Boolean);
  const weeks = load.weeks;

  return (
    <>
      <h1 className={`finding ${alert ? "text-alert" : ""}`}>{title}</h1>
      {subs.length > 0 && <p className="text-muted max-w-[72ch] mt-1.5">{subs.join(" ")}</p>}
      <p className="basis">
        From {importBatch.fileName}
        {weeks.length > 0 && <>, {fmtDate(weeks[0])} to {fmtDate(addDays(weeks[weeks.length - 1], 6))}</>}. Planned dates and effort, not measured license use.
        {gaps.length > 0 && ` ${gaps.join("; ")}.`}
      </p>
      <div className="mt-7 border-t-2 border-ink">
        {load.licenses.map((l, i) => (
          <LicenseRow
            key={l.code}
            l={l}
            color={licenseColor(i)}
            weeks={weeks}
            selected={selected?.code === l.code ? selected.week : null}
            onSelect={(week) => setSelected(selected?.code === l.code && selected.week === week ? null : { code: l.code, week })}
          />
        ))}
      </div>
      <ChartLegend />
    </>
  );
}

function LicenseRow({ l, color, weeks, selected, onSelect }: {
  l: LicenseLoad; color: string; weeks: string[]; selected: string | null; onSelect: (w: string) => void;
}) {
  const cell = selected ? l.cells.find((c) => c.week === selected) : undefined;
  return (
    <section className="border-b border-line py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-2">
        <h2 className="heading text-[21px] leading-tight flex items-baseline gap-2.5">
          <i className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: color }} />
          {l.name}
        </h2>
        <span className="text-muted text-[13.5px]">
          {l.seats === null ? "Seats not set" : `${plural(l.seats, "seat")}, ${l.always ? "24/7" : "office hours"}`}
        </span>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 my-2 text-sm text-muted">
        <span><b className="text-ink font-semibold">{l.studyCount}</b> {l.studyCount === 1 ? "study" : "studies"}</span>
        <span><b className="text-ink font-semibold">{l.cells.length}</b> weeks in use</span>
        {l.capacityDays !== null && (
          <>
            <span><b className={`font-semibold ${l.overWeeks.length ? "text-alert" : "text-ink"}`}>{l.overWeeks.length}</b> overbooked</span>
            <span><b className={`font-semibold ${l.overlapWeeks.length ? "text-warn" : "text-ink"}`}>{l.overlapWeeks.length}</b> with more studies than seats</span>
          </>
        )}
        {l.unknownEffort > 0 && <span><b className="text-ink font-semibold">{l.unknownEffort}</b> without effort</span>}
      </div>
      {l.studyCount > 0 ? (
        <LoadChart load={l} weeks={weeks} id={l.code} selected={selected} onSelect={onSelect} />
      ) : (
        <p className="text-muted text-[13.5px]">No study in this plan uses this license.</p>
      )}
      {selected && (
        <div className="panel mt-3">
          <PanelHead title={`Week of ${fmtDate(selected)}`} sub={`${fmtShort(selected)} to ${fmtDate(addDays(selected, 6))}, ${l.name}`} />
          <div className="px-4 py-3">
            {!cell ? (
              <p className="text-muted">No study uses this license in this week.</p>
            ) : (
              <>
                <p className="mb-2.5">
                  {cell.days > 0 && l.capacityDays !== null && <>Planned effort is {fmtDays(cell.days)} working days; the seats can give {fmtDays(l.capacityDays)}. </>}
                  {cell.state === "OVER" && <>That is {fmtDays(cell.days - (l.capacityDays ?? 0))} working days more than the license can deliver. </>}
                  {cell.state === "OVERLAP" && <>{cell.count} studies share {plural(l.seats ?? 0, "seat")}; the days fit if they do not need it at the same time. </>}
                  {cell.unknown > 0 && <>{plural(cell.unknown, "study has", "studies have")} no effort, so the load may be higher.</>}
                </p>
                <div className="overflow-x-auto">
                  <table>
                    <thead><tr><th>Study</th><th>Pump or study</th><th>Engineer</th><th>Planned</th><th className="text-right">Days this week</th><th>Status</th></tr></thead>
                    <tbody>
                      {cell.studies.map((s) => (
                        <tr key={s.ref + s.firstWeek}>
                          <td className="whitespace-nowrap">{s.ref}</td>
                          <td>{s.pump || s.label || "—"}</td>
                          <td>{s.engineer || "—"}</td>
                          <td className="whitespace-nowrap">{fmtShort(s.firstWeek)} to {fmtShort(addDays(s.lastWeek, 6))}</td>
                          <td className="text-right">{s.daysThisWeek === null ? <span className="flag flag-meh">No effort</span> : fmtDays(s.daysThisWeek)}</td>
                          <td>{s.status || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
