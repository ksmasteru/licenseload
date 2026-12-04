import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage, saveBlob } from "../lib/api";
import type { EventView, License, LoadView, WaitGroup, WaitSummary } from "../lib/types";
import { addDays, fmtDuration, fmtStamp, todayISO } from "../lib/format";
import { ErrorNote, PanelHead, useToast } from "../components/ui";

function eventText(e: EventView): string {
  const d = e.durationSeconds === null ? "" : fmtDuration(e.durationSeconds * 1000);
  const by = e.actor ? ` by ${e.actor.displayName}` : "";
  switch (e.type) {
    case "TAKE": return "Took the license";
    case "RELEASE": return `Released after ${d}`;
    case "AUTO_RELEASE": return `Released automatically after ${d}, no answer to the reminder`;
    case "RELEASE_BY_LEAD": return `Released${by} after ${d}`;
    case "KEEP": return "Confirmed still in use";
    case "WAIT": return "Joined the waiting line";
    case "GOT": return `Got the license after waiting ${d}`;
    case "LEAVE": return `Left the waiting line after ${d}`;
    case "REMOVED_FROM_LINE": return `Removed from the waiting line${by} after ${d}`;
  }
}

export default function ReportsPage() {
  const toast = useToast();
  const load = useQuery({ queryKey: ["load"], queryFn: async () => (await api.get<LoadView>("/api/analytics/load")).data });
  const licenses = useQuery({ queryKey: ["licenses"], queryFn: async () => (await api.get<License[]>("/api/licenses")).data });
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(todayISO());
  const [license, setLicense] = useState("");
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    // Start the period at the plan's first week, or 90 days back without a plan.
    if (from || !load.data) return;
    const weeks = load.data.load.weeks;
    setFrom(weeks.length ? weeks[0] : addDays(todayISO(), -90));
    if (weeks.length && addDays(weeks[weeks.length - 1], 6) > todayISO()) setTo(addDays(weeks[weeks.length - 1], 6));
  }, [load.data, from]);

  const params = { from: from || undefined, to: to || undefined };
  const waits = useQuery({
    queryKey: ["waits", from, to],
    enabled: !!from,
    queryFn: async () => (await api.get<WaitSummary>("/api/analytics/waits", { params })).data,
  });
  const events = useQuery({
    queryKey: ["events", from, to],
    enabled: !!from,
    queryFn: async () => (await api.get<EventView[]>("/api/board/events", { params: { ...params, limit: 300 } })).data,
  });

  async function download() {
    setDownloading(true);
    try {
      const r = await api.get<Blob>("/api/reports/capacity.xlsx", { params: { ...params, license: license || undefined }, responseType: "blob" });
      saveBlob(r.data, `PHOVA_license_capacity_${todayISO()}.xlsx`);
      toast("Report downloaded.");
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <h1 className="finding" style={{ fontSize: "clamp(24px,3.4vw,32px)" }}>License capacity report</h1>
      <p className="text-muted mt-1.5 max-w-[72ch]">
        The Excel report combines planned load from the workbook with the waits recorded on the license board, with charts, and the file fingerprint of the plan it used.
      </p>
      <div className="flex flex-wrap items-end gap-x-[18px] gap-y-3 my-5">
        <label className="grid gap-1 text-[13px] text-muted">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="grid gap-1 text-[13px] text-muted">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <label className="grid gap-1 text-[13px] text-muted">
          License
          <select value={license} onChange={(e) => setLicense(e.target.value)}>
            <option value="">All licenses</option>
            {(licenses.data ?? []).filter((l) => l.active).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-primary" disabled={downloading || !from} onClick={() => void download()}>
          {downloading ? "Preparing…" : "Download Excel report"}
        </button>
      </div>

      <section>
        <h2 className="heading text-xl">
          {waits.data ? `${fmtDuration(waits.data.totalSeconds * 1000)} lost waiting for licenses` : "Time lost waiting for licenses"}
        </h2>
        <p className="text-muted mt-1 mb-3">
          {waits.data ? `Across ${waits.data.count} ${waits.data.count === 1 ? "wait" : "waits"} that started in this period. ` : ""}
          Time lost to the license shortage, not a measure of anyone’s performance.
        </p>
        {waits.error && <ErrorNote message={errorMessage(waits.error)} />}
        {waits.data && (
          <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr))]">
            <WaitTable title="By project" label="Pump" rows={waits.data.byPump} />
            <WaitTable title="By license" label="License" rows={waits.data.byLicense} />
            <WaitTable title="By engineer" label="Engineer" rows={waits.data.byEngineer} />
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="heading text-xl">Activity log</h2>
        <p className="text-muted mt-1 mb-3">Every take, release and wait on the board, with its time. These records cannot be edited.</p>
        {events.error && <ErrorNote message={errorMessage(events.error)} />}
        <div className="panel overflow-x-auto">
          <table>
            <thead><tr><th>When</th><th>Engineer</th><th>What happened</th><th>License</th><th>Pump</th><th>Stage</th></tr></thead>
            <tbody>
              {(events.data ?? []).map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap">{fmtStamp(e.at)}</td>
                  <td>{e.user.displayName}</td>
                  <td>{eventText(e)}</td>
                  <td>{e.license.name}</td>
                  <td>{e.pump}</td>
                  <td>{e.stage}</td>
                </tr>
              ))}
              {events.data?.length === 0 && <tr><td colSpan={6} className="text-muted">Nothing happened on the board in this period.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function WaitTable({ title, label, rows }: { title: string; label: string; rows: WaitGroup[] }) {
  const top = rows[0]?.seconds || 1;
  return (
    <div className="panel">
      <PanelHead title={title} />
      <div className="overflow-x-auto">
        <table>
          <thead><tr><th>{label}</th><th className="text-right">Waits</th><th>Time lost</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td>{r.key}{r.open > 0 && <span className="flag flag-meh ml-1">waiting now</span>}</td>
                <td className="text-right">{r.count}</td>
                <td>
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <i className="block h-2 rounded-sm bg-alert shrink-0" style={{ width: Math.max(4, Math.round((r.seconds / top) * 60)) }} />
                    {fmtDuration(r.seconds * 1000)}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={3} className="text-muted">No waits yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
