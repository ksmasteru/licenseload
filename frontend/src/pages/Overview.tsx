import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Activity, License, OverviewView, PlannedStudy } from "../lib/types";
import { addDays, fmtDuration, fmtShort, fmtTime, licenseColor, plural } from "../lib/format";
import { ErrorNote, Loading } from "../components/ui";

type Mode = "people" | "projects";

/** Everyone's live license use and place in line, next to what the plan gives them this week. */
export default function OverviewPage() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["overview"], queryFn: async () => (await api.get<OverviewView>("/api/overview")).data, refetchInterval: 10_000 });
  const licenses = useQuery({ queryKey: ["licenses"], queryFn: async () => (await api.get<License[]>("/api/licenses")).data });
  const [mode, setMode] = useState<Mode>("people");
  const [skew, setSkew] = useState(0);
  const [, tick] = useState(0);
  useEffect(() => { if (q.data) setSkew(Date.parse(q.data.serverTime) - Date.now()); }, [q.data]);
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), 30_000); return () => window.clearInterval(t); }, []);
  const now = Date.now() + skew;

  const color = useMemo(() => {
    const idx = new Map((licenses.data ?? []).map((l, i) => [l.code, i]));
    return (code: string) => licenseColor(idx.get(code) ?? -1);
  }, [licenses.data]);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorNote message={errorMessage(q.error)} />;
  const d = q.data;
  const using = d.people.filter((p) => p.now.some((a) => a.kind === "USING")).length;
  const waiting = d.people.filter((p) => p.now.some((a) => a.kind === "WAITING")).length;
  const title = [
    `${plural(using, "engineer")} on a license`,
    waiting ? `${waiting} waiting` : "",
  ].filter(Boolean).join(", ") + ".";

  return (
    <>
      <h1 className={`finding ${waiting ? "text-alert" : ""}`}>{title}</h1>
      <p className="text-muted mt-1.5 max-w-[72ch]">
        Who is working on which pump right now, with which license, and what the plan gives each person this week
        (week of {fmtShort(d.week)}{d.planFile ? `, from ${d.planFile}` : ""}). Updates every few seconds.
      </p>
      {!d.planFile && <p className="basis">No planning workbook yet, so only live license use is shown. <Link className="text-flow underline" to="/data">Upload one</Link> to add planned work.</p>}

      <div className="flex gap-1 mt-5 mb-3" role="tablist" aria-label="Group by">
        {(["people", "projects"] as Mode[]).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            className={`rounded-full border px-3.5 py-1 text-sm ${mode === m ? "border-ink bg-chip font-semibold" : "border-line bg-panel"}`}>
            {m === "people" ? "By person" : "By project"}
          </button>
        ))}
      </div>

      {mode === "people" ? <ByPerson d={d} now={now} me={user?.id} color={color} /> : <ByProject d={d} now={now} color={color} />}
    </>
  );
}

function ActivityLine({ a, now, color }: { a: Activity; now: number; color: (c: string) => string }) {
  const since = fmtDuration(now - Date.parse(a.since));
  return a.kind === "USING" ? (
    <div className="flex items-baseline gap-2">
      <i className="w-2.5 h-2.5 rounded-sm inline-block shrink-0 translate-y-px" style={{ background: color(a.license.code) }} />
      <span><b className="font-semibold">{a.pump}</b>, {a.stage.toLowerCase()}, on {a.license.name} <span className="text-muted">since {fmtTime(a.since)} ({since})</span></span>
    </div>
  ) : (
    <div className="flex items-baseline gap-2">
      <span className="flag flag-meh shrink-0">Waiting</span>
      <span><b className="font-semibold">{a.pump}</b> blocked, number {a.position} in line for {a.license.name} <span className="text-muted">({since})</span></span>
    </div>
  );
}

function PlanLine({ s }: { s: PlannedStudy }) {
  return (
    <div>
      {s.pump || s.label || s.ref}
      <span className="text-muted">
        {s.licenses.length ? `, ${s.licenses.join(", ")}` : ", no license given"}
        {s.start ? `, ${fmtShort(s.start)} to ${fmtShort(addDays(s.finish ?? s.start, 6))}` : ""}
      </span>
    </div>
  );
}

function ByPerson({ d, now, me, color }: { d: OverviewView; now: number; me?: number; color: (c: string) => string }) {
  return (
    <>
    {/* Phones: one block per person instead of a wide table. */}
    <div className="grid gap-3 sm:hidden">
      {d.people.map((p) => (
        <article key={p.user.id} className="panel px-4 py-3 text-sm">
          <h2 className="font-semibold text-base">
            {p.user.displayName}{p.user.id === me && <span className="text-muted font-normal"> (you)</span>}
            {p.role === "LEAD" && <span className="text-muted font-normal text-[12.5px]">, lead</span>}
          </h2>
          <div className="grid gap-1 mt-1">
            {p.now.length ? p.now.map((a, i) => <ActivityLine key={i} a={a} now={now} color={color} />) : <span className="text-muted">No license in use</span>}
          </div>
          {p.plannedThisWeek.length > 0 && (
            <div className="mt-2 pt-2 border-t border-line">
              <span className="text-muted text-[12.5px]">Planned this week</span>
              {p.plannedThisWeek.map((s) => <PlanLine key={s.ref} s={s} />)}
            </div>
          )}
        </article>
      ))}
      {d.plannedWithoutAccount.map((o) => (
        <article key={o.name} className="panel px-4 py-3 text-sm">
          <h2 className="font-semibold text-base">{o.name}<span className="text-muted font-normal text-[12.5px]">, in the plan, no account</span></h2>
          <div className="mt-1">{o.plannedThisWeek.map((s) => <PlanLine key={s.ref} s={s} />)}</div>
        </article>
      ))}
    </div>
    <div className="panel overflow-x-auto hidden sm:block">
      <table>
        <thead><tr><th>Engineer</th><th>Right now</th><th>Planned this week</th></tr></thead>
        <tbody>
          {d.people.map((p) => (
            <tr key={p.user.id}>
              <td className="whitespace-nowrap font-semibold">
                {p.user.displayName}{p.user.id === me && <span className="text-muted font-normal"> (you)</span>}
                {p.role === "LEAD" && <span className="block text-muted font-normal text-[12.5px]">Lead</span>}
              </td>
              <td className="min-w-[320px]">
                {p.now.length ? <div className="grid gap-1">{p.now.map((a, i) => <ActivityLine key={i} a={a} now={now} color={color} />)}</div>
                  : <span className="text-muted">No license in use</span>}
              </td>
              <td className="min-w-[240px]">
                {p.plannedThisWeek.length ? <div className="grid gap-1">{p.plannedThisWeek.map((s) => <PlanLine key={s.ref} s={s} />)}</div>
                  : <span className="text-muted">Nothing planned</span>}
              </td>
            </tr>
          ))}
          {d.plannedWithoutAccount.map((o) => (
            <tr key={o.name}>
              <td className="whitespace-nowrap font-semibold">{o.name}<span className="block text-muted font-normal text-[12.5px]">In the plan, no account</span></td>
              <td><span className="text-muted">Not on the board</span></td>
              <td><div className="grid gap-1">{o.plannedThisWeek.map((s) => <PlanLine key={s.ref} s={s} />)}</div></td>
            </tr>
          ))}
        </tbody>
      </table>
      {d.plannedWithoutAccount.length > 0 && (
        <p className="px-4 py-2.5 border-t border-line text-[13px] text-muted">
          Names marked “In the plan, no account” appear in the workbook but match nobody who logs in. A lead can fix this under Settings, People, “Name in the planning workbook”.
        </p>
      )}
    </div>
    </>
  );
}

interface ProjectRow { pump: string; using: { name: string; a: Activity }[]; waiting: { name: string; a: Activity }[]; planned: { name: string; s: PlannedStudy }[] }

function ByProject({ d, now, color }: { d: OverviewView; now: number; color: (c: string) => string }) {
  const rows = useMemo(() => {
    const map = new Map<string, ProjectRow>();
    const row = (pump: string) => {
      const key = pump.trim() || "No pump given";
      if (!map.has(key)) map.set(key, { pump: key, using: [], waiting: [], planned: [] });
      return map.get(key)!;
    };
    for (const p of d.people) {
      for (const a of p.now) (a.kind === "USING" ? row(a.pump).using : row(a.pump).waiting).push({ name: p.user.displayName, a });
      for (const s of p.plannedThisWeek) row(s.pump || s.label || s.ref).planned.push({ name: p.user.displayName, s });
    }
    for (const o of d.plannedWithoutAccount) for (const s of o.plannedThisWeek) row(s.pump || s.label || s.ref).planned.push({ name: o.name, s });
    const score = (r: ProjectRow) => (r.waiting.length ? 0 : r.using.length ? 1 : 2);
    return [...map.values()].sort((a, b) => score(a) - score(b) || a.pump.localeCompare(b.pump));
  }, [d]);

  if (!rows.length) return <p className="text-muted">Nobody is on a license and nothing is planned this week.</p>;
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr))]">
      {rows.map((r) => (
        <article key={r.pump} className={`panel px-4 py-3 ${r.waiting.length ? "border-l-4 border-l-warn" : ""}`}>
          <h2 className="heading text-lg leading-tight mb-1.5">{r.pump}</h2>
          <div className="grid gap-1.5 text-sm">
            {r.using.map(({ name, a }, i) => (
              <div key={`u${i}`} className="flex items-baseline gap-2">
                <i className="w-2.5 h-2.5 rounded-sm inline-block shrink-0 translate-y-px" style={{ background: color(a.license.code) }} />
                <span><b className="font-semibold">{name}</b> on {a.license.name}, {a.stage.toLowerCase()} <span className="text-muted">({fmtDuration(now - Date.parse(a.since))})</span></span>
              </div>
            ))}
            {r.waiting.map(({ name, a }, i) => (
              <div key={`w${i}`} className="flex items-baseline gap-2">
                <span className="flag flag-meh shrink-0">Blocked</span>
                <span><b className="font-semibold">{name}</b> waiting for {a.license.name} <span className="text-muted">({fmtDuration(now - Date.parse(a.since))})</span></span>
              </div>
            ))}
            {r.planned.length > 0 && (
              <div className="text-muted">
                Planned this week: {r.planned.map(({ name, s }) => `${name}${s.licenses.length ? ` (${s.licenses.join(", ")})` : ""}`).join("; ")}
              </div>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
