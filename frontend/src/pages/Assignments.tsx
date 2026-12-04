import { Fragment, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "../lib/api";
import type { BlockReason, Task, TaskStatus, TasksView } from "../lib/types";
import { fmtDate, fmtDuration, fmtShort, fmtStamp, plural } from "../lib/format";
import { REASONS, STATUS, ACTION_TEXT } from "../lib/tasks";
import { History } from "../components/TaskCard";
import { Empty, ErrorNote, Loading, PanelHead } from "../components/ui";

/** For leads: every assignment in the current plan, what state it is in, and what blocked it. */
export default function AssignmentsPage() {
  const q = useQuery({ queryKey: ["tasks", "all"], queryFn: async () => (await api.get<TasksView>("/api/tasks")).data, refetchInterval: 20_000 });
  const [engineer, setEngineer] = useState("");
  const [status, setStatus] = useState<TaskStatus | "">("");
  const [open, setOpen] = useState<string | null>(null);
  const [skew, setSkew] = useState(0);
  useEffect(() => { if (q.data) setSkew(Date.parse(q.data.serverTime) - Date.now()); }, [q.data]);

  const tasks = q.data?.tasks ?? [];
  const engineers = useMemo(() => [...new Set(tasks.map((t) => t.engineer || "No engineer given"))].sort(), [tasks]);
  const order: Record<TaskStatus, number> = { BLOCKED: 0, IN_PROGRESS: 1, NOT_STARTED: 2, DONE: 3 };
  // Blocked work first: that is what a lead needs to act on.
  const list = tasks
    .filter((t) => (!engineer || (t.engineer || "No engineer given") === engineer) && (!status || t.status === status))
    .sort((a, b) => order[a.status] - order[b.status] || (a.start ?? "9999").localeCompare(b.start ?? "9999"));
  const now = Date.now() + skew;
  const blockedTime = (t: Task) => t.blockedSeconds * 1000;

  const byReason = useMemo(() => {
    // Time per reason: closed blocks are in history; the current block counts up to now.
    const acc = new Map<BlockReason, number>();
    for (const t of tasks) {
      let from: { at: number; reason: BlockReason } | null = null;
      for (const e of t.history) {
        const at = Date.parse(e.at);
        if (from && e.action !== "BLOCK") { acc.set(from.reason, (acc.get(from.reason) ?? 0) + (at - from.at)); from = null; }
        if (e.action === "BLOCK" && e.reason && !from) from = { at, reason: e.reason };
      }
      if (from) acc.set(from.reason, (acc.get(from.reason) ?? 0) + (now - from.at));
    }
    return [...acc.entries()].sort((a, b) => b[1] - a[1]);
  }, [tasks, now]);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorNote message={errorMessage(q.error)} />;
  if (!q.data.planFile) return <Empty title="No plan yet">Upload the planning workbook on the Data page; its studies become the assignments here.</Empty>;

  const count = (s: TaskStatus) => tasks.filter((t) => t.status === s).length;
  const blockedNow = tasks.filter((t) => t.status === "BLOCKED");
  const top = byReason[0]?.[1] || 1;

  return (
    <>
      <h1 className={`finding ${blockedNow.length ? "text-alert" : ""}`} style={{ fontSize: "clamp(24px,3.4vw,34px)" }}>
        {blockedNow.length ? `${plural(blockedNow.length, "study", "studies")} blocked right now.` : "Nothing is blocked right now."}
      </h1>
      <p className="text-muted mt-1.5 max-w-[72ch]">
        Assignments come from {q.data.planFile}. Engineers report Started, Blocked (with the reason), Resumed and Done on their My tasks page.
        You are told as soon as someone is blocked.
      </p>

      <div className="flex flex-wrap gap-2 mt-5">
        {(Object.keys(STATUS) as TaskStatus[]).map((s) => (
          <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(status === s ? "" : s)}
            className={`rounded-full border px-3 py-1 text-[13px] ${status === s ? "border-ink bg-chip" : "border-line bg-panel"}`}>
            {STATUS[s].label} <b className={s === "BLOCKED" && count(s) ? "text-alert" : ""}>{count(s)}</b>
          </button>
        ))}
        <select aria-label="Engineer" value={engineer} onChange={(e) => setEngineer(e.target.value)} className="ml-auto">
          <option value="">All engineers</option>
          {engineers.map((n) => <option key={n}>{n}</option>)}
        </select>
      </div>

      {byReason.length > 0 && (
        <div className="panel mt-4">
          <PanelHead title="What blocks the work" sub="Total time studies spent blocked, by the reason engineers gave." />
          <ul className="px-4 py-3 grid gap-1.5 text-sm">
            {byReason.map(([r, ms]) => (
              <li key={r} className="grid grid-cols-[minmax(150px,240px)_1fr] items-center gap-3">
                <span>{REASONS[r]}</span>
                <span className="flex items-center gap-2 whitespace-nowrap">
                  <i className="block h-2 rounded-sm bg-warn shrink-0" style={{ width: Math.max(4, Math.round((ms / top) * 160)) }} />
                  {fmtDuration(ms)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="panel overflow-x-auto mt-4">
        <table>
          <thead>
            <tr><th>Engineer</th><th>Study</th><th>Planned</th><th>Status</th><th>Blocked by</th><th className="text-right">Time blocked</th><th>Last update</th></tr>
          </thead>
          <tbody>
            {list.map((t) => {
              const last = t.history[t.history.length - 1];
              return (
                <Fragment key={t.key}>
                  <tr className={`cursor-pointer hover:bg-chip ${t.status === "BLOCKED" ? "bg-warn-soft/40" : ""}`} onClick={() => setOpen(open === t.key ? null : t.key)}>
                    <td className="whitespace-nowrap">{t.engineer || <span className="text-muted">No engineer given</span>}</td>
                    <td><b className="font-semibold whitespace-nowrap">{t.pump || t.label || t.ref}</b> <span className="text-muted whitespace-nowrap">{t.ref}</span></td>
                    <td className="whitespace-nowrap">{t.start ? `${fmtShort(t.start)} to ${fmtDate(t.finish ?? t.start)}` : "—"}</td>
                    <td className="whitespace-nowrap"><span className={STATUS[t.status].cls}>{STATUS[t.status].label}</span></td>
                    <td>{t.status === "BLOCKED" && t.blockedReason ? (
                      <span className="text-warn">{REASONS[t.blockedReason]}{t.blockedNote ? `: ${t.blockedNote}` : ""} <span className="text-muted">({fmtDuration(now - Date.parse(t.statusSince ?? q.data.serverTime))})</span></span>
                    ) : "—"}</td>
                    <td className="text-right whitespace-nowrap">{t.blockedSeconds ? fmtDuration(blockedTime(t)) : "—"}</td>
                    <td className="whitespace-nowrap text-muted">{last ? `${ACTION_TEXT[last.action]} ${fmtStamp(last.at)}, ${last.by.displayName}` : "No update yet"}</td>
                  </tr>
                  {open === t.key && (
                    <tr><td colSpan={7} className="bg-paper">{t.history.length ? <History task={t} /> : <span className="text-muted text-[13px]">No updates recorded yet.</span>}</td></tr>
                  )}
                </Fragment>
              );
            })}
            {list.length === 0 && <tr><td colSpan={7} className="text-muted">No assignments match.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
