import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { BoardView, LicenseBoard, Reference, SessionView, StudiesView } from "../lib/types";
import { fmtDuration, fmtTime, licenseColor } from "../lib/format";
import { ErrorNote, Loading, useToast } from "../components/ui";

const DEFAULT_STAGE = (name: string) => (/cfx|blade/i.test(name) ? "Hydraulic geometry" : "Solving");

export default function BoardPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const board = useQuery({
    queryKey: ["board"],
    queryFn: async () => (await api.get<BoardView>("/api/board")).data,
    refetchInterval: 5000,
  });
  const reference = useQuery({ queryKey: ["reference"], queryFn: async () => (await api.get<Reference>("/api/reference")).data, staleTime: Infinity });
  const studies = useQuery({ queryKey: ["studies"], queryFn: async () => (await api.get<StudiesView>("/api/studies")).data });

  // Clock skew between this browser and the server, so durations match what the server records.
  const [skew, setSkew] = useState(0);
  const [, tick] = useState(0);
  useEffect(() => {
    if (board.data) setSkew(Date.parse(board.data.serverTime) - Date.now());
  }, [board.data]);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const now = Date.now() + skew;

  const act = useMutation({
    mutationFn: async ({ url, body, method }: { url: string; body?: unknown; done?: string; method?: "POST" | "DELETE" }) =>
      (method === "DELETE" ? await api.delete<BoardView>(url) : await api.post<BoardView>(url, body ?? {})).data,
    onSuccess: (data, vars) => {
      qc.setQueryData(["board"], data);
      if (vars.done) toast(vars.done);
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const pumps = useMemo(() => {
    const set = new Set<string>(Object.values(reference.data?.pumps ?? {}));
    studies.data?.studies.forEach((s) => s.pump && set.add(s.pump));
    return [...set].sort();
  }, [reference.data, studies.data]);

  if (board.isLoading) return <Loading />;
  if (board.error || !board.data) return <ErrorNote message={errorMessage(board.error)} />;

  const waitingTotal = board.data.licenses.reduce((n, l) => n + l.queue.length, 0);
  const busy = board.data.licenses.filter((l) => l.free === 0).length;
  const headline = waitingTotal
    ? `${waitingTotal} ${waitingTotal === 1 ? "person is" : "people are"} waiting for a license.`
    : busy
      ? `${busy} of ${board.data.licenses.length} licenses are fully in use.`
      : "Every license has a free seat.";

  return (
    <>
      <h1 className={`finding ${waitingTotal ? "text-alert" : ""}`}>{headline}</h1>
      <p className="text-muted max-w-[72ch] mt-1.5">
        Take a license when you start, release it when you finish. When it is busy, join the line: you get it automatically when it is released, and the wait is recorded against your project.
      </p>
      <datalist id="pump-list">
        {pumps.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <div className="grid gap-4 mt-6 [grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr))]">
        {board.data.licenses.map((lb, i) => (
          <LicenseCard
            key={lb.license.id}
            lb={lb}
            color={licenseColor(i)}
            now={now}
            stages={reference.data?.stages ?? []}
            busy={act.isPending}
            onAction={(url, body, done, method) => act.mutate({ url, body, done, method })}
          />
        ))}
      </div>
    </>
  );
}

function LicenseCard({ lb, color, now, stages, busy, onAction }: {
  lb: LicenseBoard;
  color: string;
  now: number;
  stages: string[];
  busy: boolean;
  onAction: (url: string, body?: unknown, done?: string, method?: "POST" | "DELETE") => void;
}) {
  const { user } = useAuth();
  const [pump, setPump] = useState("");
  const [stage, setStage] = useState(DEFAULT_STAGE(lb.license.name));
  const mine = lb.sessions.find((s) => s.user.id === user?.id);
  const place = lb.queue.findIndex((q) => q.user.id === user?.id);
  const free = lb.free > 0 && lb.queue.length === 0;
  const state = free ? (
    <span className="text-ok font-semibold text-[13.5px]">{lb.free === lb.seats ? "Free" : `${lb.free} of ${lb.seats} free`}</span>
  ) : (
    <span className="text-alert font-semibold text-[13.5px]">In use{lb.queue.length ? `, ${lb.queue.length} waiting` : ""}</span>
  );

  function submit(take: boolean) {
    if (!pump.trim()) return;
    onAction(`/api/board/licenses/${lb.license.id}/${take ? "take" : "wait"}`, { pump: pump.trim(), stage },
      take ? `You have ${lb.license.name}.` : `You are in line for ${lb.license.name}. The wait is recorded against ${pump.trim()}.`);
  }

  return (
    <article className="panel flex flex-col border-t-4" style={{ borderTopColor: color }}>
      <header className="flex items-baseline justify-between gap-2.5 px-4 pt-3 pb-2">
        <h2 className="heading text-xl leading-tight">{lb.license.name}</h2>
        {state}
      </header>
      <div className="px-4 pb-1.5">
        {lb.sessions.length === 0 && <div className="border-t border-line py-2.5 text-muted text-sm">Nobody is using it.</div>}
        {lb.sessions.map((s) => (
          <Holder key={s.id} s={s} own={s.user.id === user?.id} now={now} onAction={onAction} busy={busy} />
        ))}
        {lb.queue.map((q, i) => (
          <div key={q.id} className="border-t border-line py-2.5 -mx-4 px-4 flex justify-between gap-2.5 text-sm" style={{ background: "linear-gradient(90deg, var(--warn-soft), transparent 70%)" }}>
            <div>
              <b className="font-semibold">{i + 1}. {q.user.displayName}</b>
              {q.user.id === user?.id && <span className="text-muted"> (you)</span>}
              <div className="text-muted text-[13px]">Blocked: {q.pump}, {q.stage.toLowerCase()}</div>
              <div className="text-muted text-[13px]">Waiting since {fmtTime(q.since)}, {fmtDuration(now - Date.parse(q.since))}</div>
            </div>
            {q.user.id === user?.id && (
              <button type="button" className="btn btn-small self-start" disabled={busy} onClick={() => onAction(`/api/board/waits/${q.id}/leave`, undefined, "You left the line.")}>
                Leave line
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="mt-auto border-t border-line px-4 pt-3 pb-3.5 flex flex-wrap items-center gap-2">
        {!mine && place < 0 && !free && (
          <div className="basis-full -mt-0.5 mb-1 text-[13px]">
            {lb.watcherIds.includes(user?.id ?? -1) ? (
              <span className="text-muted">
                You will be told when it is free.{" "}
                <button type="button" className="text-flow underline" disabled={busy} onClick={() => onAction(`/api/board/licenses/${lb.license.id}/watch`, undefined, "You will no longer be told.", "DELETE")}>Stop</button>
              </span>
            ) : (
              <button type="button" className="text-flow underline" disabled={busy} onClick={() => onAction(`/api/board/licenses/${lb.license.id}/watch`, undefined, `You will be told when ${lb.license.name} is free.`)}>
                Tell me when it is free
              </button>
            )}
          </div>
        )}
        {mine ? (
          <span className="text-muted text-[13.5px]">You are using this license. Release it when you finish so the next person gets it.</span>
        ) : place >= 0 ? (
          <span className="text-muted text-[13.5px]">You are number {place + 1} in line. You get the license automatically when it is released.</span>
        ) : (
          <>
            <input list="pump-list" placeholder="Pump" aria-label="Pump" value={pump} onChange={(e) => setPump(e.target.value)} className="flex-[1_1_130px] min-w-0" />
            <select aria-label="Stage" value={stage} onChange={(e) => setStage(e.target.value)} className="flex-[1_1_130px] min-w-0">
              {stages.map((st) => (
                <option key={st}>{st}</option>
              ))}
            </select>
            {free ? (
              <button type="button" className="btn btn-primary btn-small" disabled={busy || !pump.trim()} onClick={() => submit(true)}>
                Take license
              </button>
            ) : (
              <button type="button" className="btn btn-small" disabled={busy || !pump.trim()} onClick={() => submit(false)}>
                I need it
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}

function Holder({ s, own, now, busy, onAction }: {
  s: SessionView;
  own: boolean;
  now: number;
  busy: boolean;
  onAction: (url: string, body?: unknown, done?: string) => void;
}) {
  const { canManage } = useAuth();
  const reminderDue = s.reminderAt !== null && Date.parse(s.reminderAt) <= now;
  const runLeft = s.runLimitAt === null ? null : Date.parse(s.runLimitAt) - now;
  return (
    <div className="border-t border-line py-2.5 flex justify-between gap-2.5 text-sm">
      <div>
        <b className="font-semibold">{s.user.displayName}</b>
        {own && <span className="text-muted"> (you)</span>}
        <div className="text-muted text-[13px]">{s.pump}, {s.stage.toLowerCase()}</div>
        <div className="text-muted text-[13px]">Since {fmtTime(s.startedAt)}, {fmtDuration(now - Date.parse(s.startedAt))}</div>
        {runLeft !== null && (
          runLeft > 0
            ? <div className="text-muted text-[13px]">Run limit in {fmtDuration(runLeft)}</div>
            : <div className="text-alert text-[13px] font-semibold">Past the run limit, needs a restart</div>
        )}
        {reminderDue && s.autoReleaseAt && (
          <div className="text-warn text-[13px] font-semibold">Still in use? Released automatically at {fmtTime(s.autoReleaseAt)} if nobody answers.</div>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5 justify-end self-start">
        {own && reminderDue && (
          <button type="button" className="btn btn-small" disabled={busy} onClick={() => onAction(`/api/board/sessions/${s.id}/keep`, undefined, "Marked as still in use.")}>
            Still using
          </button>
        )}
        {(own || canManage) && (
          <button type="button" className="btn btn-small" disabled={busy} onClick={() => onAction(`/api/board/sessions/${s.id}/release`, undefined, "Released.")}>
            {own ? "Release" : "Release for them"}
          </button>
        )}
      </div>
    </div>
  );
}
