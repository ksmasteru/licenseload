import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, errorMessage, saveBlob } from "../lib/api";
import type { Analysis, Category, ReasonGroup, ReasonRow, StageRow } from "../lib/types";
import { addDays, fmtDate, todayISO } from "../lib/format";
import { GROUP_COLOR, GROUP_LABEL, HEALTH, STAGE_LABEL, ago, days, pct } from "../lib/designs";
import { useDesigns } from "./Designs";
import { Empty, ErrorNote, Loading, PanelHead } from "../components/ui";

type Period = "all" | "30" | "90" | "year";
const PERIODS: { key: Period; label: string }[] = [
  { key: "all", label: "Everything recorded" },
  { key: "90", label: "Last 90 days" },
  { key: "30", label: "Last 30 days" },
  { key: "year", label: "This year" },
];
const GROUPS: ReasonGroup[] = ["REVIEWS", "INPUTS", "PLANNING", "TOOLS"];
const n = (v: number) => Math.round(v).toLocaleString("en-GB");

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "bad" | "meh" }) {
  return (
    <div className="panel px-4 py-3 min-w-0">
      <div className="text-muted text-[12.5px] font-semibold">{label}</div>
      <div className={`font-cond font-semibold text-[30px] leading-tight [font-variant-numeric:proportional-nums] ${tone === "bad" ? "text-alert" : tone === "meh" ? "text-warn" : ""}`}>{value}</div>
      {sub && <div className="text-muted text-[12.5px]">{sub}</div>}
    </div>
  );
}

/** Horizontal bars, one per reason, coloured by group. The value is always written next to the bar. */
function ReasonChart({ rows }: { rows: ReasonRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.days));
  const groupTotals = GROUPS.map((g) => ({ g, days: rows.filter((r) => r.group === g).reduce((a, r) => a + r.days, 0) }));
  return (
    <>
      <div className="flex flex-wrap gap-x-5 gap-y-1 px-4 pt-3 text-[12.5px]" aria-label="Groups">
        {groupTotals.map(({ g, days: d }) => (
          <span key={g} className="flex items-center gap-1.5">
            <i className="block w-2.5 h-2.5 rounded-sm" style={{ background: GROUP_COLOR[g] }} />
            {GROUP_LABEL[g]} <b className="font-semibold">{n(d)} d</b>
          </span>
        ))}
      </div>
      <ul className="px-4 py-3 grid gap-2">
        {rows.filter((r) => r.days > 0 || r.openNow > 0).map((r) => (
          <li key={r.reason} className="grid grid-cols-[minmax(170px,260px)_1fr] items-center gap-3 text-[13.5px]" tabIndex={0}
            title={`${r.label}: ${r.days} days over ${r.occurrences} times (${r.avgDays} days each), on ${r.designs} designs${r.openNow ? `, ${r.openNow} blocked now` : ""}`}>
            <span className="leading-tight">{r.label}<span className="block text-muted text-[12px]">{r.groupLabel}</span></span>
            <span className="flex items-center gap-2 min-w-0">
              <i className="block h-2.5 shrink-0 rounded-r-[4px]" style={{ width: `max(3px, ${(r.days / max) * 72}%)`, background: GROUP_COLOR[r.group] }} />
              <span className="whitespace-nowrap"><b className="font-semibold">{days(r.days)}</b>
                <span className="text-muted"> · {r.occurrences}× · {r.avgDays} d each{r.openNow ? ` · ${r.openNow} now` : ""}</span></span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Open designs per stage: past their planned finish (with the word) and within plan. */
function StageChart({ rows }: { rows: StageRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.open));
  return (
    <>
      <div className="flex flex-wrap gap-5 px-4 pt-3 text-[12.5px]">
        <span className="flex items-center gap-1.5"><i className="block w-2.5 h-2.5 rounded-sm bg-alert" />Past planned finish</span>
        <span className="flex items-center gap-1.5"><i className="block w-2.5 h-2.5 rounded-sm bg-line-strong" />Within plan</span>
      </div>
      <ul className="px-4 py-3 grid gap-2">
        {rows.map((r) => (
          <li key={r.stage} className="grid grid-cols-[minmax(170px,260px)_1fr] items-center gap-3 text-[13.5px]" tabIndex={0}
            title={`${r.label}: ${r.open} open, ${r.overdue} past planned finish (${r.daysOverdue} days in total)${r.blockedNow ? `, ${r.blockedNow} blocked` : ""}`}>
            <span>{r.label}</span>
            <span className="flex items-center gap-2 min-w-0">
              <span className="flex gap-[2px] shrink-0" style={{ width: `${(r.open / max) * 72}%` }}>
                {r.overdue > 0 && <i className="block h-2.5 bg-alert" style={{ flex: r.overdue }} />}
                {r.open - r.overdue > 0 && <i className="block h-2.5 rounded-r-[4px] bg-line-strong" style={{ flex: r.open - r.overdue }} />}
              </span>
              <span className="whitespace-nowrap">
                <b className="font-semibold">{r.open}</b> open
                {r.overdue > 0 && <span className="text-alert"> · {r.overdue} late ({n(r.daysOverdue)} d)</span>}
                {r.blockedNow > 0 && <span className="text-warn"> · {r.blockedNow} blocked</span>}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Where design time goes and why: blocked time by cause, where designs wait, who carries the delays. */
export default function TimeLostPage() {
  const [period, setPeriod] = useState<Period>("all");
  const [category, setCategory] = useState<Category | "">("");
  const [busy, setBusy] = useState(false);
  const [exportError, setExportError] = useState("");
  const designs = useDesigns();
  const range = useMemo(() => {
    const today = todayISO();
    if (period === "30") return { from: addDays(today, -30) };
    if (period === "90") return { from: addDays(today, -90) };
    if (period === "year") return { from: `${today.slice(0, 4)}-01-01` };
    return {};
  }, [period]);
  const params = { ...range, ...(category ? { category } : {}) };
  const q = useQuery({
    queryKey: ["design-analysis", params],
    queryFn: async () => (await api.get<Analysis>("/api/designs/analysis", { params })).data,
    placeholderData: (prev) => prev,
    refetchInterval: 60_000,
  });

  const exportXlsx = async () => {
    setBusy(true);
    setExportError("");
    try {
      const r = await api.get("/api/designs/export.xlsx", { responseType: "blob", params });
      saveBlob(r.data as Blob, `PHOVA_design_follow_up_${todayISO()}.xlsx`);
    } catch (e) {
      setExportError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorNote message={errorMessage(q.error)} />;
  const a = q.data;
  const t = a.totals;
  if (!t.designs) {
    return <Empty title="No designs yet">Import the design follow-up workbook on the <Link className="text-flow underline" to="/designs">Designs</Link> page first.</Empty>;
  }
  const worst = [...a.stages].sort((x, y) => y.overdue - x.overdue || y.daysOverdue - x.daysOverdue)[0];
  const reasons = a.reasons.filter((r) => r.days > 0 || r.openNow > 0);
  const slips = a.reasons.filter((r) => r.slipDays > 0);
  const meta = designs.data?.meta;
  const me = !a.allPeople ? a.people[0] : undefined;

  return (
    <div className={q.isFetching ? "opacity-70 transition-opacity" : ""}>
      <h1 className={`finding ${t.late ? "text-alert" : ""}`} style={{ fontSize: "clamp(24px,3.4vw,36px)" }}>
        {t.late
          ? `${t.late} of ${t.open} open designs are past their planned finish: ${n(t.daysLate)} days late in total.`
          : `None of the ${t.open} open designs is past its planned finish.`}
      </h1>
      {worst && worst.overdue > 0 && (
        <p className="text-[17px] mt-2 max-w-[72ch]">
          The biggest group, <b>{worst.overdue}</b>, is at <b>{worst.label}</b>{worst.blockedNow ? `, ${worst.blockedNow} of them marked blocked` : ""}.
          {reasons[0] && <> The cause that has cost the most time so far is <b>{reasons[0].label.toLowerCase()}</b> ({days(reasons[0].days)}).</>}
        </p>
      )}
      <p className="basis">
        Calendar days, {fmtDate(a.from)} to {fmtDate(a.to)}. Built from what is recorded: blocks and their reasons, forecast changes, stage progress.
        {a.trackedSince ? ` Recorded in the app since ${fmtDate(a.trackedSince)}.` : " So far only the imported tracker: blocked time and time per stage fill in as the team updates in the app."}
      </p>

      <div className="flex flex-wrap gap-2 mt-5 items-center">
        <select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
          {PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
        <select aria-label="Valves or pumps" value={category} onChange={(e) => setCategory(e.target.value as Category | "")}>
          <option value="">Valves and pumps</option>
          <option value="VALVE">Valves</option>
          <option value="PUMP">Pumps</option>
        </select>
        <button type="button" className="btn btn-small ml-auto" disabled={busy} onClick={() => void exportXlsx()}>{busy ? "Preparing…" : "Export to Excel"}</button>
      </div>
      {exportError && <ErrorNote message={exportError} />}

      <div className="grid gap-3 mt-4 grid-cols-[repeat(auto-fill,minmax(180px,1fr))]">
        <Tile label="Open designs" value={String(t.open)} sub={`${t.designs - t.open} completed`} />
        <Tile label="Past planned finish" value={String(t.late)} sub={`${n(t.daysLate)} days late in total`} tone={t.late ? "bad" : undefined} />
        <Tile label="Released on time" value={t.released ? `${t.releasedOnTime} of ${t.released}` : "—"} sub={`within ${a.settings.slipToleranceDays} days of plan, in the period`} />
        <Tile label="Days blocked" value={n(t.blockedDays)} sub={`${t.blockedNow} blocked right now`} tone={t.blockedNow ? "meh" : undefined} />
        <Tile label="Not updated" value={String(t.stale)} sub={`open designs with no update in ${a.settings.staleDays} days`} tone={t.stale ? "meh" : undefined} />
      </div>

      <div className="panel mt-4">
        <PanelHead title="Why work stops" sub="Days designs spent blocked, by the reason given. License waits on the board count for the design named as the pump." />
        {reasons.length ? <ReasonChart rows={a.reasons} /> : (
          <p className="px-4 py-4 text-muted text-[13.5px] max-w-[80ch]">
            No blocked time recorded in this period yet. When an engineer presses <b>Blocked…</b> on a design and chooses why, the days it stays blocked are counted here.
          </p>
        )}
        {(t.slipDaysUnexplained > 0 || t.notExplained > 0) && (
          <p className="px-4 pb-4 text-[13.5px] text-warn max-w-[80ch]">
            {t.slipDaysUnexplained > 0 && `${n(t.slipDaysUnexplained)} days were added to forecast finishes without a reason (from the tracker). `}
            {t.notExplained > 0 && `${t.notExplained} late designs have no recorded cause yet: the next weekly update should say why.`}
          </p>
        )}
      </div>

      {slips.length > 0 && (
        <div className="panel mt-4 overflow-x-auto">
          <PanelHead title="Why finish dates moved" sub="Each time a forecast finish moved later, the days it moved and the reason given." />
          <table>
            <thead><tr><th>Reason</th><th>Group</th><th className="text-right">Times</th><th className="text-right">Days added</th></tr></thead>
            <tbody>
              {slips.map((r) => (
                <tr key={r.reason}>
                  <td><i className="inline-block w-2 h-2 rounded-full mr-2" style={{ background: GROUP_COLOR[r.group] }} />{r.label}</td>
                  <td className="text-muted">{r.groupLabel}</td><td className="text-right">{r.slipCount}</td><td className="text-right font-semibold">{n(r.slipDays)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="panel mt-4">
        <PanelHead title="Where designs wait" sub="Open designs by the stage they are in now." />
        <StageChart rows={a.stages} />
        <div className="overflow-x-auto border-t border-line">
          <table>
            <thead>
              <tr><th>Stage</th><th className="text-right">In it now</th><th className="text-right">Average time there so far</th>
                <th className="text-right">Average time it took (recorded)</th><th className="text-right">Planned (average)</th></tr>
            </thead>
            <tbody>
              {a.stages.map((s) => (
                <tr key={s.stage}>
                  <td>{s.label}</td>
                  <td className="text-right">{s.open}</td>
                  <td className="text-right">{s.avgAgeDays == null
                    ? <span className="text-muted">{s.open ? "entered before the import" : "—"}</span>
                    : `${days(s.avgAgeDays)}${s.ageKnown < s.open ? ` (${s.ageKnown} of ${s.open} known)` : ""}`}</td>
                  <td className="text-right">{s.avgKnownDays == null ? <span className="text-muted">not enough records</span> : `${days(s.avgKnownDays)} (${s.knownCount})`}</td>
                  <td className="text-right">{s.avgPlannedDays == null ? "—" : days(s.avgPlannedDays)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {a.stuck.length > 0 && (
        <div className="panel mt-4 overflow-x-auto">
          <PanelHead title="Late or blocked the longest" sub="Open designs past their plan or blocked now, most days late first." />
          <table>
            <thead><tr><th>Design</th><th>Lead</th><th>Stage</th><th className="text-right">Days late</th><th>In stage</th><th>Blocked by</th><th>Last progress</th></tr></thead>
            <tbody>
              {a.stuck.map((s) => (
                <tr key={s.id}>
                  <td><Link to={`/designs?open=${s.id}`} className="text-flow"><b className="font-semibold">{s.code}</b> {s.model}</Link></td>
                  <td className="whitespace-nowrap">{s.lead ?? "—"}</td>
                  <td className="whitespace-nowrap">{s.stage ? STAGE_LABEL[s.stage] : "—"} <span className={HEALTH[s.health].cls}>{HEALTH[s.health].label}</span></td>
                  <td className="text-right font-semibold text-alert">{s.daysLate || "—"}</td>
                  <td className="whitespace-nowrap">{s.inStageKnown ? days(s.inStageDays) : s.inStageDays >= 1 ? `at least ${days(s.inStageDays)}` : <span className="text-muted">before the import</span>}</td>
                  <td className="text-warn">{s.blockReason ? `${meta?.reasons.find((r) => r.key === s.blockReason)?.label ?? s.blockReason} (${days(s.blockDays ?? 0)})` : <span className="text-muted">—</span>}</td>
                  <td className="text-muted whitespace-nowrap">{s.daysSinceProgress == null ? "none recorded" : ago(s.daysSinceProgress)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(a.allPeople || me) && (
        <div className="panel mt-4 overflow-x-auto">
          <PanelHead title={a.allPeople ? "People" : "Your numbers"}
            sub={a.allPeople
              ? "Visible to leads only. Read lateness with its cause: time lost to reviews, inputs or other work is not the engineer’s speed."
              : "Only you and the leads see this."} />
          <table>
            <thead>
              <tr><th>Engineer</th><th className="text-right">Active (lead / co)</th><th className="text-right">Past planned finish</th><th className="text-right">Days late</th>
                <th className="text-right">Released on time</th><th className="text-right">Average finish slip</th><th className="text-right">Days blocked</th><th>Main cause</th><th>Oldest update</th></tr>
            </thead>
            <tbody>
              {a.people.map((p) => (
                <tr key={p.name}>
                  <td className="whitespace-nowrap">{p.name}{!p.hasAccount && <span className="flag ml-1.5">no account</span>}</td>
                  <td className="text-right">{p.active} / {p.coActive}</td>
                  <td className={`text-right ${p.late ? "text-alert font-semibold" : ""}`}>{p.late}</td>
                  <td className="text-right">{p.daysLate ? n(p.daysLate) : "—"}</td>
                  <td className="text-right">{p.released ? `${p.releasedOnTime} of ${p.released}` : "—"}</td>
                  <td className="text-right">{p.avgSlip == null ? "—" : `${p.avgSlip > 0 ? "+" : ""}${p.avgSlip} d`}</td>
                  <td className="text-right">{p.blockedDays ? n(p.blockedDays) : "—"}</td>
                  <td>{p.topReason ? meta?.reasons.find((r) => r.key === p.topReason)?.label ?? p.topReason : <span className="text-muted">—</span>}</td>
                  <td className={p.stale ? "text-warn whitespace-nowrap" : "text-muted whitespace-nowrap"}>{p.daysSinceUpdate == null ? "—" : ago(p.daysSinceUpdate)}</td>
                </tr>
              ))}
              {a.people.length === 0 && <tr><td colSpan={9} className="text-muted">No designs name you as lead or co-designer.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-muted text-[12.5px] mt-4 max-w-[90ch]">
        Status thresholds: at risk {pct(a.settings.atRisk)} behind the time-based plan, delayed {pct(a.settings.delayed)} behind or past the planned finish,
        slip tolerance {a.settings.slipToleranceDays} days. Leads can change them under Settings.
      </p>
    </div>
  );
}
