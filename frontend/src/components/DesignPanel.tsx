import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "../lib/api";
import type { BoardView, DelayReason, Design, DesignDetail, DesignMeta, ReasonGroup, Stage } from "../lib/types";
import { addDays, fmtDate, fmtStamp, todayISO } from "../lib/format";
import {
  DESIGN_STAGES, GROUP_COLOR, GROUP_LABEL, HEALTH, PRODUCT_STAGES, STAGE_LABEL, STAGE_SHORT, days, daysSince, describe, pct,
  reasonLabel,
} from "../lib/designs";
import { ErrorNote, Loading, useToast } from "./ui";

export function HealthFlag({ d }: { d: Pick<Design, "health"> }) {
  return <span className={HEALTH[d.health].cls}>{HEALTH[d.health].label}</span>;
}

/** Five thin segments, one per design stage. A stage that does not apply shows a dash. */
export function StageBar({ d }: { d: Design }) {
  return (
    <span className="inline-flex gap-[2px] align-middle" role="img"
      aria-label={DESIGN_STAGES.map((s) => `${STAGE_LABEL[s]} ${d.pct[s] == null ? "not applicable" : pct(d.pct[s])}`).join(", ")}>
      {DESIGN_STAGES.map((s) => {
        const v = d.pct[s];
        return (
          <span key={s} title={`${STAGE_LABEL[s]}: ${v == null ? "not applicable" : pct(v)}`}
            className={`relative block w-[22px] h-2 rounded-sm overflow-hidden ${v == null ? "border border-dashed border-line-strong" : "bg-line"}`}>
            {v != null && <i className={`absolute inset-y-0 left-0 ${d.stage === s ? "bg-flow" : "bg-line-strong"}`} style={{ width: `${v * 100}%` }} />}
          </span>
        );
      })}
    </span>
  );
}

function useDesignAction(id: number, onDone?: () => void) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async ({ path, body, method = "post" }: { path: string; body: unknown; method?: "post" | "put"; done: string }) =>
      (await api[method]<DesignDetail>(`/api/designs/${id}/${path}`, body)).data,
    onSuccess: (data, vars) => {
      qc.setQueryData(["design", id], data);
      void qc.invalidateQueries({ queryKey: ["designs"] });
      void qc.invalidateQueries({ queryKey: ["design-analysis"] });
      toast(vars.done);
      onDone?.();
    },
  });
}

function ReasonSelect({ meta, value, onChange, id }: { meta: DesignMeta; value: DelayReason | ""; onChange: (r: DelayReason | "") => void; id: string }) {
  const groups = useMemo(() => {
    const m = new Map<ReasonGroup, typeof meta.reasons>();
    meta.reasons.forEach((r) => m.set(r.group, [...(m.get(r.group) ?? []), r]));
    return [...m.entries()];
  }, [meta]);
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value as DelayReason | "")} required className="w-full">
      <option value="">Choose why…</option>
      {groups.map(([g, list]) => (
        <optgroup key={g} label={GROUP_LABEL[g]}>
          {list.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="grid gap-1 text-[13px]">
      <span className="text-muted font-semibold">{label}</span>
      {children}
      {hint && <span className="text-muted text-[12.5px]">{hint}</span>}
    </label>
  );
}

/** The weekly update: stage %, forecast finish (and why, when it moves later), next action and comment. */
function UpdateForm({ d, meta, onClose }: { d: Design; meta: DesignMeta; onClose: () => void }) {
  const act = useDesignAction(d.id, onClose);
  const initial = (s: Stage) => (d.pct[s] == null ? "NA" : String(Math.round((d.pct[s] ?? 0) * 100)));
  const [vals, setVals] = useState<Record<Stage, string>>(() =>
    Object.fromEntries([...DESIGN_STAGES, ...PRODUCT_STAGES].map((s) => [s, initial(s)])) as Record<Stage, string>);
  const [forecast, setForecast] = useState(d.forecastFinish ?? "");
  const [reason, setReason] = useState<DelayReason | "">("");
  const [forecastNote, setForecastNote] = useState("");
  const [next, setNext] = useState(d.nextAction ?? "");
  const [comment, setComment] = useState(d.comment ?? "");

  const base = d.forecastFinish ?? d.plannedFinish;
  const later = !!forecast && forecast !== d.forecastFinish && !!base && forecast > base;
  const changedPct = Object.fromEntries(Object.entries(vals).filter(([s, v]) => v !== initial(s as Stage))) as Partial<Record<Stage, string>>;
  const body = {
    pct: Object.fromEntries(Object.entries(changedPct).map(([s, v]) => [s, v === "NA" ? "NA" : String(Number(v) / 100)])),
    forecastFinish: forecast && forecast !== d.forecastFinish ? forecast : null,
    forecastReason: later ? reason || null : null,
    forecastNote: later ? forecastNote : null,
    nextAction: next !== (d.nextAction ?? "") ? next : null,
    comment: comment !== (d.comment ?? "") ? comment : null,
  };
  const unchanged = !Object.keys(changedPct).length && !body.forecastFinish && body.nextAction == null && body.comment == null;
  const bad = Object.values(vals).some((v) => v !== "NA" && (v === "" || isNaN(Number(v)) || Number(v) < 0 || Number(v) > 100));

  const stageInput = (s: Stage) => (
    <div key={s} className="grid gap-1 text-[13px]">
      <span className="text-muted font-semibold">{STAGE_LABEL[s]}</span>
      <span className="flex items-center gap-1.5">
        <input type="number" min={0} max={100} step={5} inputMode="numeric" aria-label={`${STAGE_LABEL[s]} %`} className="w-[72px]"
          disabled={vals[s] === "NA"} value={vals[s] === "NA" ? "" : vals[s]} onChange={(e) => setVals({ ...vals, [s]: e.target.value })} />
        <span className="text-muted">%</span>
        <label className="flex items-center gap-1 text-muted ml-1">
          <input type="checkbox" checked={vals[s] === "NA"} onChange={(e) => setVals({ ...vals, [s]: e.target.checked ? "NA" : "0" })} /> NA
        </label>
      </span>
    </div>
  );

  return (
    <form className="grid gap-4 mt-3 p-4 border border-line rounded-lg bg-panel"
      onSubmit={(e) => { e.preventDefault(); act.mutate({ path: "update", body, done: unchanged ? "Recorded: no change this week." : "Weekly update saved." }); }}>
      <div>
        <h3 className="heading text-lg">Weekly update</h3>
        <p className="text-muted text-[13px]">Type each stage’s progress, or NA if the stage does not apply. Saving with no change still records that you checked.</p>
      </div>
      <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(190px,1fr))]">{DESIGN_STAGES.map(stageInput)}</div>
      <details>
        <summary className="cursor-pointer text-[13px] text-flow">After release: PM approval, foundry RFQ, prototype</summary>
        <div className="grid gap-3 mt-2 grid-cols-[repeat(auto-fill,minmax(190px,1fr))]">{PRODUCT_STAGES.map(stageInput)}</div>
      </details>
      <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
        <Field label="Forecast finish" hint={`Planned finish ${fmtDate(d.plannedFinish) || "not set"}. Never change the plan here, only the forecast.`}>
          <input type="date" value={forecast} onChange={(e) => setForecast(e.target.value)} />
        </Field>
        {later && (
          <>
            <Field label="Why does the finish move later?">
              <ReasonSelect id={`fr-${d.id}`} meta={meta} value={reason} onChange={setReason} />
            </Field>
            <Field label={reason === "OTHER" ? "What happened (required)" : "Detail (optional)"}>
              <input value={forecastNote} maxLength={500} onChange={(e) => setForecastNote(e.target.value)} />
            </Field>
          </>
        )}
      </div>
      <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
        <Field label="Next action"><input value={next} maxLength={300} onChange={(e) => setNext(e.target.value)} /></Field>
        <Field label="Blockers / comments"><textarea rows={2} value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} /></Field>
      </div>
      {act.error && <ErrorNote message={errorMessage(act.error)} />}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={act.isPending || bad || (later && (!reason || (reason === "OTHER" && !forecastNote.trim())))}>
          {unchanged ? "Save: no change this week" : "Save weekly update"}
        </button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

function BlockForm({ d, meta, onClose }: { d: Design; meta: DesignMeta; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [reason, setReason] = useState<DelayReason | "">("");
  const [note, setNote] = useState("");
  const [since, setSince] = useState(todayISO());
  const [licenseId, setLicenseId] = useState("");
  const license = reason === "LICENSE";
  // A license wait is also put in that license's line, named after this design, so it counts on both sides once.
  const board = useQuery({ queryKey: ["board"], enabled: license, queryFn: async () => (await api.get<BoardView>("/api/board")).data });
  const chosen = board.data?.licenses.find((l) => String(l.license.id) === licenseId);
  const seatFree = !!chosen && chosen.free > 0 && chosen.queue.length === 0;
  const act = useMutation({
    mutationFn: async () => {
      if (license && chosen) {
        try {
          await api.post(`/api/board/licenses/${chosen.license.id}/wait`, { pump: d.model, stage: d.stage ? STAGE_LABEL[d.stage] : "Design" });
        } catch (e) {
          if (!/already in line/i.test(errorMessage(e))) throw e;
        }
      }
      return (await api.post<DesignDetail>(`/api/designs/${d.id}/block`, { reason, note: note || (chosen ? chosen.license.name : ""), since })).data;
    },
    onSuccess: (data) => {
      qc.setQueryData(["design", d.id], data);
      void qc.invalidateQueries({ queryKey: ["designs"] });
      void qc.invalidateQueries({ queryKey: ["design-analysis"] });
      void qc.invalidateQueries({ queryKey: ["board"] });
      toast(license && chosen ? `Blocked, and you are in line for ${chosen.license.name}.` : "Recorded as blocked. Your lead is told.");
      onClose();
    },
  });
  return (
    <form className="grid gap-3 mt-3 p-4 border border-line rounded-lg bg-panel" onSubmit={(e) => { e.preventDefault(); act.mutate(); }}>
      <div>
        <h3 className="heading text-lg">{d.blockReason ? "Blocked for another reason" : "Work on this design has stopped"}</h3>
        <p className="text-muted text-[13px]">The days it stays blocked are counted against the reason you choose, so the team can see what costs the most time.</p>
      </div>
      <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
        <Field label="Why"><ReasonSelect id={`br-${d.id}`} meta={meta} value={reason} onChange={setReason} /></Field>
        {license && (
          <Field label="Which license" hint={seatFree ? "A seat is free right now: take it on My tasks instead." : "You join its waiting line, recorded against this design."}>
            <select value={licenseId} onChange={(e) => setLicenseId(e.target.value)} required>
              <option value="">Choose…</option>
              {board.data?.licenses.map((l) => (
                <option key={l.license.id} value={l.license.id}>{l.license.name} ({l.free ? `${l.free} free` : `${l.queue.length} waiting`})</option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Stopped on" hint={license ? "License waits start now." : "Today, or the day it really stopped (up to 90 days ago)."}>
          <input type="date" value={license ? todayISO() : since} disabled={license} max={todayISO()} min={addDays(todayISO(), -90)} onChange={(e) => setSince(e.target.value)} />
        </Field>
        <Field label={reason === "OTHER" ? "What is blocking it (required)" : "Detail (optional)"}>
          <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="e.g. committee meets on the 20th" />
        </Field>
      </div>
      {act.error && <ErrorNote message={errorMessage(act.error)} />}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary"
          disabled={act.isPending || !reason || (reason === "OTHER" && !note.trim()) || (license && (!chosen || seatFree))}>Mark blocked</button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

function PlanForm({ d, onClose }: { d: Design; onClose: () => void }) {
  const act = useDesignAction(d.id, onClose);
  const [f, setF] = useState({
    model: d.model, family: d.family ?? "", series: d.series ?? "", lead: d.lead ?? "", co: d.co ?? "", priority: d.priority ?? "",
    plannedStart: d.plannedStart ?? "", plannedFinish: d.plannedFinish ?? "", protoPlanned: d.protoPlanned ?? "", protoActual: d.protoActual ?? "",
    note: "",
  });
  const [stages, setStages] = useState<Partial<Record<Stage, string>>>({ ...d.planStages });
  const baseline = (!!d.plannedStart && f.plannedStart !== d.plannedStart) || (!!d.plannedFinish && f.plannedFinish !== d.plannedFinish);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const body = {
    ...f,
    plannedStart: f.plannedStart || null, plannedFinish: f.plannedFinish || null, protoPlanned: f.protoPlanned || null, protoActual: f.protoActual || null,
    planStages: Object.fromEntries(Object.entries(stages).filter(([, v]) => v)),
  };
  return (
    <form className="grid gap-3 mt-3 p-4 border border-line rounded-lg bg-panel"
      onSubmit={(e) => { e.preventDefault(); act.mutate({ path: "plan", body, method: "put", done: "Plan saved." }); }}>
      <h3 className="heading text-lg">Plan</h3>
      <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(180px,1fr))]">
        <Field label="Product / model"><input value={f.model} onChange={set("model")} /></Field>
        <Field label="Family"><input value={f.family} onChange={set("family")} /></Field>
        <Field label="Series"><input value={f.series} onChange={set("series")} /></Field>
        <Field label="Design lead"><input value={f.lead} onChange={set("lead")} /></Field>
        <Field label="Co-designer"><input value={f.co} onChange={set("co")} placeholder="none" /></Field>
        <Field label="Priority"><input value={f.priority} onChange={set("priority")} /></Field>
        <Field label="Planned start"><input type="date" value={f.plannedStart} onChange={set("plannedStart")} /></Field>
        <Field label="Planned finish"><input type="date" value={f.plannedFinish} onChange={set("plannedFinish")} /></Field>
        {DESIGN_STAGES.map((s) => (
          <Field key={s} label={`${STAGE_SHORT[s]} planned start`}>
            <input type="date" value={stages[s] ?? ""} onChange={(e) => setStages({ ...stages, [s]: e.target.value })} />
          </Field>
        ))}
        <Field label="Prototype test planned"><input type="date" value={f.protoPlanned} onChange={set("protoPlanned")} /></Field>
        <Field label="Prototype test actual"><input type="date" value={f.protoActual} onChange={set("protoActual")} /></Field>
      </div>
      <Field label={baseline ? "Why the planned dates change (required)" : "Note (optional)"}
        hint="Changing the planned start or finish hides lateness, so the reason is kept with the change.">
        <input value={f.note} maxLength={500} onChange={set("note")} />
      </Field>
      {act.error && <ErrorNote message={errorMessage(act.error)} />}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={act.isPending || (baseline && !f.note.trim())}>Save plan</button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted text-[12.5px]">{label}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}

const signed = (n: number | null) => (n == null ? "" : n > 0 ? ` (+${n} d)` : n < 0 ? ` (${n} d)` : " (on time)");

/** Everything about one design, with the actions its lead, co-designer or a lead can take. */
export default function DesignPanel({ id, meta, canManage, now }: { id: number; meta: DesignMeta; canManage: boolean; now: number }) {
  const q = useQuery({ queryKey: ["design", id], queryFn: async () => (await api.get<DesignDetail>(`/api/designs/${id}`)).data });
  const [form, setForm] = useState<"" | "update" | "block" | "plan">("");
  const resume = useDesignAction(id);
  if (q.isLoading) return <div className="p-4"><Loading /></div>;
  if (q.error || !q.data) return <ErrorNote message={errorMessage(q.error)} />;
  const d = q.data.design;
  const inStage = daysSince(d.inStageSince, now);

  return (
    <div className="p-4 grid gap-4">
      {d.blockReason && (
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-warn-soft px-3 py-2 text-sm">
          <span className="text-warn font-semibold">
            Blocked since {fmtDate(d.blockSince)} ({days(daysSince(d.blockSince, now) ?? 0)}): {reasonLabel(meta, d.blockReason)}
          </span>
          {d.blockNote && <span>{d.blockNote}</span>}
          {d.canEdit && (
            <button type="button" className="btn btn-small ml-auto" disabled={resume.isPending}
              onClick={() => resume.mutate({ path: "unblock", body: {}, done: "Work resumed. The blocked time is recorded." })}>
              Work resumed
            </button>
          )}
        </div>
      )}

      <dl className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(150px,1fr))] text-[13.5px]">
        <Fact label="Progress / planned">{pct(d.progress)} / {pct(d.plannedPct)}</Fact>
        <Fact label="Current stage">{d.stage ? STAGE_LABEL[d.stage] : "Released"}</Fact>
        <Fact label="In this stage">
          {inStage == null ? "—" : d.inStageKnown ? days(inStage) : inStage >= 1 ? `at least ${days(inStage)} (entered before the import)` : "entered before the import"}
        </Fact>
        <Fact label="Planned">{d.plannedStart ? `${fmtDate(d.plannedStart)} → ${fmtDate(d.plannedFinish)}` : "Not planned"}</Fact>
        <Fact label="Started">{d.actualStart ? `${fmtDate(d.actualStart)}${signed(d.startSlipDays)}` : "Not yet"}</Fact>
        <Fact label={d.actualFinish ? "Released" : "Forecast finish"}>
          {d.actualFinish ? `${fmtDate(d.actualFinish)}${signed(d.finishSlipDays)}` : d.forecastFinish ? `${fmtDate(d.forecastFinish)}${signed(d.finishSlipDays)}` : "Same as plan"}
        </Fact>
        <Fact label="Time blocked (total)">{d.timesBlocked ? `${days(d.blockedDays)}, ${d.timesBlocked}×` : "None recorded"}</Fact>
        <Fact label="Last update">
          <span className={d.stale ? "text-warn" : ""}>{d.lastUpdate ? fmtStamp(d.lastUpdate) : "Never"}{d.stale ? " (stale)" : ""}</span>
        </Fact>
      </dl>

      <div className="grid gap-1.5">
        {[...DESIGN_STAGES, ...PRODUCT_STAGES].map((s) => {
          const v = d.pct[s];
          return (
            <div key={s} className="grid grid-cols-[minmax(150px,190px)_minmax(120px,360px)_auto] justify-start items-center gap-3 text-[13px]">
              <span className={d.stage === s ? "font-semibold" : "text-muted"}>{STAGE_LABEL[s]}</span>
              <span className={`relative h-2 rounded-sm overflow-hidden ${v == null ? "border border-dashed border-line-strong" : "bg-line"}`}>
                {v != null && <i className={`absolute inset-y-0 left-0 rounded-sm ${d.stage === s ? "bg-flow" : "bg-line-strong"}`} style={{ width: `${v * 100}%` }} />}
              </span>
              <span className="whitespace-nowrap">
                <span className="inline-block w-[38px] text-right tabular-nums">{v == null ? <span className="text-muted">NA</span> : pct(v)}</span>
                {d.planStages[s] && <span className="text-muted"> · planned start {fmtDate(d.planStages[s])}</span>}
              </span>
            </div>
          );
        })}
      </div>

      {(d.nextAction || d.comment) && (
        <div className="grid gap-1 text-[13.5px]">
          {d.nextAction && <p><b className="font-semibold">Next action:</b> {d.nextAction}</p>}
          {d.comment && <p><b className="font-semibold">Blockers / comments:</b> {d.comment}</p>}
        </div>
      )}

      {d.canEdit && !form && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary btn-small" onClick={() => setForm("update")}>Weekly update</button>
          {d.health !== "COMPLETED" && (
            <button type="button" className="btn btn-small" onClick={() => setForm("block")}>{d.blockReason ? "Change the reason" : "Blocked…"}</button>
          )}
          {canManage && <button type="button" className="btn btn-small" onClick={() => setForm("plan")}>Edit plan</button>}
        </div>
      )}
      {form === "update" && <UpdateForm d={d} meta={meta} onClose={() => setForm("")} />}
      {form === "block" && <BlockForm d={d} meta={meta} onClose={() => setForm("")} />}
      {form === "plan" && <PlanForm d={d} onClose={() => setForm("")} />}
      {resume.error && <ErrorNote message={errorMessage(resume.error)} />}

      <details>
        <summary className="cursor-pointer text-[13px] text-flow">History ({q.data.history.length})</summary>
        <ol className="mt-2 grid gap-1 text-[13px]">
          {q.data.history.map((e) => (
            <li key={e.id} className="grid grid-cols-[150px_1fr] gap-3">
              <span className="text-muted whitespace-nowrap" title={`Recorded ${fmtStamp(e.at)}`}>{fmtStamp(e.effective)}</span>
              <span>
                {e.reason && e.type === "BLOCKED" && (
                  <i className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle" style={{ background: GROUP_COLOR[meta.reasons.find((r) => r.key === e.reason)?.group ?? "OTHER"] }} />
                )}
                {describe(e, meta)}{e.note && e.type !== "IMPORTED" ? <span className="text-muted">: {e.note}</span> : null}
                <span className="text-muted"> · {e.by.displayName}</span>
              </span>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
