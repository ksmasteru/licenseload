import { useState } from "react";
import type { BlockReason, LicenseBoard, Task, TaskAction } from "../lib/types";
import { useAuth } from "../lib/auth";
import { ACTION_TEXT, REASONS, STATUS } from "../lib/tasks";
import { fmtDate, fmtDuration, fmtShort, fmtStamp, fmtTime } from "../lib/format";

type Work = { pump: string; stage: string };

interface Props {
  task: Task;
  now: number;
  busy: boolean;
  /** Licenses on the board, by code. */
  licenses: Map<string, LicenseBoard>;
  onAct: (action: TaskAction, reason?: BlockReason, note?: string) => void;
  onBoard: (url: string, done: string, body?: unknown) => void;
  onWait: (lines: LicenseBoard[], work: Work, block: boolean) => void;
}

const DEFAULT_STAGE = (name: string) => (/cfx|blade/i.test(name) ? "Hydraulic geometry" : "Solving");

/** One assigned study. A study that needs a license can only start once the engineer holds it; when it is busy they join the line and the study is blocked. */
export default function TaskCard({ task: t, now, busy, licenses, onAct, onBoard, onWait }: Props) {
  const { user } = useAuth();
  const [blocking, setBlocking] = useState(false);
  const [reason, setReason] = useState<BlockReason>(t.licenseCodes.length ? "LICENSE" : "INPUT_DATA");
  const [note, setNote] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const st = STATUS[t.status];
  const blockedNow = t.status === "BLOCKED" && t.statusSince ? now - Date.parse(t.statusSince) : 0;

  const needs = t.licenseCodes.map((code, i) => {
    const lb = licenses.get(code);
    const mine = lb?.sessions.find((s) => s.user.id === user?.id) ?? null;
    const place = lb ? lb.queue.findIndex((q) => q.user.id === user?.id) : -1;
    const free = !!lb && lb.free > 0 && lb.queue.length === 0;
    return { code, name: lb?.license.name ?? t.licenses[i] ?? code, lb, mine, place, free };
  });
  const tracked = needs.filter((n) => n.lb);
  const allHeld = tracked.every((n) => n.mine);
  const toQueue = tracked.filter((n) => !n.mine && n.place < 0 && !n.free).map((n) => n.lb!);
  const open = t.status !== "DONE";
  const work = (name: string): Work => ({
    pump: (t.pump || t.label || t.ref).slice(0, 120),
    stage: (t.category || DEFAULT_STAGE(name)).slice(0, 80),
  });

  function confirmBlock() {
    if (reason === "OTHER" && !note.trim()) return;
    onAct("BLOCK", reason, note.trim() || undefined);
    setBlocking(false);
    setNote("");
  }

  return (
    <article className={`panel px-4 py-3.5 ${t.status === "BLOCKED" ? "border-l-4 border-l-warn" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="heading text-lg leading-tight">{t.label || t.pump || t.ref}</h3>
        <span className={st.cls}>{st.label}{t.statusSince ? ` since ${fmtStamp(t.statusSince)}` : ""}</span>
      </div>
      <p className="text-muted text-[13.5px] mt-0.5">{[t.ref, t.pump, t.category].filter(Boolean).join(", ")}</p>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-0.5 text-sm mt-2">
        <dt className="text-muted">Planned</dt>
        <dd>{t.start ? `${fmtShort(t.start)} to ${fmtDate(t.finish ?? t.start)}` : "No dates"}{t.due && <span className="text-muted">, due {fmtDate(t.due)}</span>}</dd>
        {t.workbookStatus && (<><dt className="text-muted">In the workbook</dt><dd>{t.workbookStatus}</dd></>)}
        {t.status === "BLOCKED" && t.blockedReason && (
          <>
            <dt className="text-muted">Blocked by</dt>
            <dd className="text-warn font-semibold">{REASONS[t.blockedReason]}{t.blockedNote ? `: ${t.blockedNote}` : ""} <span className="text-muted font-normal">({fmtDuration(blockedNow)})</span></dd>
          </>
        )}
        {t.blockedSeconds > 0 && (<><dt className="text-muted">Time blocked</dt><dd>{fmtDuration(t.blockedSeconds * 1000)} in total, {t.timesBlocked} {t.timesBlocked === 1 ? "time" : "times"}</dd></>)}
      </dl>

      <div className="mt-3 border-t border-line pt-2.5">
        <div className="text-muted text-[12.5px] uppercase tracking-[0.06em] font-semibold">License</div>
        {needs.length === 0 && <p className="text-sm mt-1">No license needed. You can start straight away.</p>}
        {needs.map((n) => {
          const reminderDue = n.mine?.reminderAt != null && Date.parse(n.mine.reminderAt) <= now;
          return (
            <div key={n.code} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
              <div className="min-w-0">
                <b className="font-semibold">{n.name}</b>{" "}
                {!n.lb ? <span className="text-muted">not tracked on the board</span>
                  : n.mine ? <span className="text-ok font-semibold">yours since {fmtTime(n.mine.startedAt)}</span>
                  : n.place >= 0 ? <span className="text-warn font-semibold">you are number {n.place + 1} in line</span>
                  : n.free ? <span className="text-ok">free</span>
                  : <span className="text-alert">in use by {n.lb.sessions.map((s) => s.user.displayName).join(", ") || "others"}{n.lb.queue.length ? `, ${n.lb.queue.length} waiting` : ""}</span>}
                {reminderDue && n.mine?.autoReleaseAt && (
                  <div className="text-warn text-[13px] font-semibold">Still in use? Released automatically at {fmtTime(n.mine.autoReleaseAt)} if you do not answer.</div>
                )}
              </div>
              <div className="flex gap-1.5">
                {n.lb && n.mine && reminderDue && (
                  <button type="button" className="btn btn-small" disabled={busy} onClick={() => onBoard(`/api/board/sessions/${n.mine!.id}/keep`, "Marked as still in use.")}>Still using</button>
                )}
                {n.lb && n.mine && (
                  <button type="button" className="btn btn-small" disabled={busy} onClick={() => onBoard(`/api/board/sessions/${n.mine!.id}/release`, `Released ${n.name}.`)}>Release</button>
                )}
                {n.lb && !n.mine && n.place >= 0 && (
                  <button type="button" className="btn btn-small" disabled={busy} onClick={() => onBoard(`/api/board/waits/${n.lb!.queue[n.place].id}/leave`, "You left the line.")}>Leave line</button>
                )}
                {n.lb && open && !n.mine && n.place < 0 && n.free && (
                  <button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={() => onBoard(`/api/board/licenses/${n.lb!.license.id}/take`, `You have ${n.name}.`, work(n.name))}>Take license</button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {blocking ? (
        <div className="mt-3 border-t border-line pt-3 grid gap-2">
          <label className="grid gap-1 text-sm">
            What is blocking it?
            <select value={reason} onChange={(e) => setReason(e.target.value as BlockReason)}>
              {(Object.keys(REASONS) as BlockReason[]).map((r) => <option key={r} value={r}>{REASONS[r]}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Details {reason === "OTHER" ? "(needed)" : "(optional)"}
            <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={reason === "INPUT_DATA" ? "Which data, from whom" : ""} />
          </label>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary btn-small" disabled={busy || (reason === "OTHER" && !note.trim())} onClick={confirmBlock}>Mark as blocked</button>
            <button type="button" className="btn btn-small" onClick={() => setBlocking(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <>
          {open && t.status !== "IN_PROGRESS" && !allHeld && (
            <p className="text-[13px] text-muted mt-2">
              {toQueue.length
                ? "The license is busy. Join the line: the study is marked blocked and the license comes to you when it is released."
                : tracked.some((n) => n.place >= 0)
                  ? "You get the license automatically when it is released. Then press Resume."
                  : "Take the license to start this study."}
            </p>
          )}
          {t.status === "BLOCKED" && t.blockedReason === "LICENSE" && allHeld && tracked.length > 0 && (
            <p className="text-[13px] text-ok font-semibold mt-2">The license is yours now. Press Resume.</p>
          )}
          <div className="flex flex-wrap items-center gap-2 mt-3">
            {t.status === "NOT_STARTED" && <button type="button" className="btn btn-primary btn-small" disabled={busy || !allHeld} onClick={() => onAct("START")}>Start</button>}
            {t.status === "BLOCKED" && <button type="button" className="btn btn-primary btn-small" disabled={busy || !allHeld} onClick={() => onAct("RESUME")}>Resume</button>}
            {toQueue.length > 0 && (t.status === "NOT_STARTED" || t.status === "BLOCKED") && (
              <button type="button" className="btn btn-small" disabled={busy} onClick={() => onWait(toQueue, work(toQueue[0].license.name), t.status === "NOT_STARTED")}>
                {t.status === "NOT_STARTED" ? "Join the line and mark blocked" : "Join the line"}
              </button>
            )}
            {(t.status === "NOT_STARTED" || t.status === "IN_PROGRESS") && <button type="button" className="btn btn-small" disabled={busy} onClick={() => setBlocking(true)}>Blocked…</button>}
            {open && <button type="button" className="btn btn-small" disabled={busy} onClick={() => onAct("DONE")}>Done</button>}
            {t.status === "DONE" && <button type="button" className="btn btn-small" disabled={busy} onClick={() => onAct("REOPEN")}>Reopen</button>}
            {t.history.length > 0 && (
              <button type="button" className="btn btn-quiet btn-small ml-auto" aria-expanded={showHistory} onClick={() => setShowHistory((s) => !s)}>
                History ({t.history.length})
              </button>
            )}
          </div>
        </>
      )}
      {showHistory && <History task={t} />}
    </article>
  );
}

export function History({ task }: { task: Task }) {
  return (
    <ol className="mt-2.5 border-t border-line pt-2 text-[13px] grid gap-1">
      {[...task.history].reverse().map((e, i) => (
        <li key={i}>
          <span className="text-muted">{fmtStamp(e.at)}</span> {ACTION_TEXT[e.action]}
          {e.reason && `: ${REASONS[e.reason]}`}{e.note && `, “${e.note}”`}
          <span className="text-muted"> by {e.by.displayName}</span>
        </li>
      ))}
    </ol>
  );
}
