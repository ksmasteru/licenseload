import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { api, errorMessage, saveBlob } from "../lib/api";
import type { Category, DesignImportInfo, DesignImportPreview, DesignsView, Health, Stage } from "../lib/types";
import { fmtDate, fmtShort, fmtStamp, plural } from "../lib/format";
import { DESIGN_STAGES, HEALTH, STAGE_LABEL, STAGE_SHORT, finishShown, isOpen, nameKey, pct, reasonLabel } from "../lib/designs";
import DesignPanel, { HealthFlag, StageBar } from "../components/DesignPanel";
import DesignTimeline from "../components/DesignTimeline";
import { Empty, ErrorNote, Loading, PanelHead, useToast } from "../components/ui";

export const useDesigns = () =>
  useQuery({ queryKey: ["designs"], queryFn: async () => (await api.get<DesignsView>("/api/designs")).data, refetchInterval: 60_000 });

function TrackerImport({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const form = (f: File) => { const fd = new FormData(); fd.append("file", f); return fd; };
  const preview = useMutation({ mutationFn: async (f: File) => (await api.post<DesignImportPreview>("/api/designs/import/preview", form(f))).data });
  const commit = useMutation({
    mutationFn: async (f: File) => (await api.post<DesignImportInfo>("/api/designs/import", form(f))).data,
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ["designs"] });
      void qc.invalidateQueries({ queryKey: ["design-analysis"] });
      toast(`Imported: ${plural(r.created, "new design")}, ${plural(r.updated, "design")} updated.`);
      onDone();
    },
  });
  const p = preview.data;
  return (
    <div className="panel mt-4">
      <PanelHead title="Import the design tracker" sub="The Excel follow-up workbook (one row per design). Designs already in the app keep their history; every difference is recorded as a change by you." />
      <div className="p-4 grid gap-3">
        <div className="flex flex-wrap gap-2 items-center">
          <input ref={input} type="file" accept=".xlsx,.xlsm" className="max-w-full"
            onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f) preview.mutate(f); }} />
          {preview.isPending && <span className="text-muted text-sm">Reading…</span>}
        </div>
        {preview.error && <ErrorNote message={errorMessage(preview.error)} />}
        {p && (
          <div className="grid gap-2 text-[13.5px]">
            <p><b>{plural(p.designs, "design")}</b> in sheet “{p.sheet}”: {plural(p.newCodes.length, "new one")}, {p.existingCodes.length} already in the app.
              {p.firstImport && " The status rules (thresholds and stage weights) are taken from its Settings sheet."}</p>
            {p.asOf && (
              <p>Its percentages are dated {fmtDate(p.asOf)} (the report date in its Settings sheet), so that is the last update shown for
                each design. Anything not updated since then counts as late against today’s plan.</p>
            )}
            {p.namesWithoutAccount.length > 0 && (
              <p className="text-warn">No account yet for {p.namesWithoutAccount.join(", ")}. They cannot update their designs until an admin creates their account
                (with this name as “Name in the planning workbook”).</p>
            )}
            {p.issues.length > 0 && (
              <details open>
                <summary className="cursor-pointer font-semibold">Check these ({p.issues.length})</summary>
                <ul className="list-disc pl-5 mt-1 grid gap-0.5">{p.issues.map((i) => <li key={i}>{i}</li>)}</ul>
              </details>
            )}
            {commit.error && <ErrorNote message={errorMessage(commit.error)} />}
            <div className="flex gap-2">
              <button type="button" className="btn btn-primary" disabled={!file || commit.isPending} onClick={() => file && commit.mutate(file)}>
                Import {plural(p.designs, "design")}
              </button>
              <button type="button" className="btn" onClick={onDone}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function AddDesign({ onDone }: { onDone: (id: number) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({ code: "", model: "", family: "", series: "", lead: "", co: "", plannedStart: "", plannedFinish: "" });
  const [na, setNa] = useState<Stage[]>([]);
  const add = useMutation({
    mutationFn: async () => (await api.post<{ design: { id: number } }>("/api/designs", {
      ...f, plannedStart: f.plannedStart || null, plannedFinish: f.plannedFinish || null, notApplicable: na,
    })).data,
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ["designs"] }); toast(`${f.code.toUpperCase()} added.`); onDone(r.design.id); },
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="panel mt-4" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
      <PanelHead title="Add a design" sub="IDs starting with V are valves, P are pumps." />
      <div className="p-4 grid gap-3">
        <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(170px,1fr))] text-[13px]">
          {([["code", "ID (e.g. V-20)"], ["model", "Product / model"], ["family", "Family"], ["series", "Series"], ["lead", "Design lead"], ["co", "Co-designer"]] as const).map(([k, l]) => (
            <label key={k} className="grid gap-1"><span className="text-muted font-semibold">{l}</span><input value={f[k]} onChange={set(k)} required={k === "code" || k === "model"} /></label>
          ))}
          <label className="grid gap-1"><span className="text-muted font-semibold">Planned start</span><input type="date" value={f.plannedStart} onChange={set("plannedStart")} /></label>
          <label className="grid gap-1"><span className="text-muted font-semibold">Planned finish</span><input type="date" value={f.plannedFinish} onChange={set("plannedFinish")} /></label>
        </div>
        <fieldset className="flex flex-wrap gap-3 text-[13px]">
          <legend className="text-muted font-semibold mb-1">Stages that do not apply</legend>
          {DESIGN_STAGES.map((s) => (
            <label key={s} className="flex items-center gap-1">
              <input type="checkbox" checked={na.includes(s)} onChange={(e) => setNa(e.target.checked ? [...na, s] : na.filter((x) => x !== s))} />
              {STAGE_LABEL[s]}
            </label>
          ))}
        </fieldset>
        {add.error && <ErrorNote message={errorMessage(add.error)} />}
        <div className="flex gap-2">
          <button type="submit" className="btn btn-primary" disabled={add.isPending}>Add design</button>
          <button type="button" className="btn" onClick={() => onDone(0)}>Cancel</button>
        </div>
      </div>
    </form>
  );
}

const HEALTH_ORDER: Health[] = ["DELAYED", "AT_RISK", "ON_HOLD", "ON_TRACK", "UPCOMING", "NOT_PLANNED", "COMPLETED"];

/** The shared tracker: every valve and pump design, its stage progress, status and what blocks it. */
export default function DesignsPage({ mineOnly = false }: { mineOnly?: boolean }) {
  const q = useDesigns();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [health, setHealth] = useState<Health | "">("");
  const [lead, setLead] = useState("");
  const [blockedOnly, setBlockedOnly] = useState(false);
  const [showDone, setShowDone] = useState(mineOnly);
  const [view, setView] = useState<"table" | "timeline">("table");
  const [panel, setPanel] = useState<"" | "import" | "add">("");
  const [busy, setBusy] = useState(false);
  const [exportError, setExportError] = useState("");
  const open = Number(params.get("open") ?? 0) || null;
  const setOpen = (id: number | null) => {
    const p = new URLSearchParams(params);
    if (id) p.set("open", String(id)); else p.delete("open");
    setParams(p, { replace: true });
  };
  const [skew, setSkew] = useState(0);
  useEffect(() => { if (q.data) setSkew(Date.parse(q.data.serverTime) - Date.now()); }, [q.data]);
  const now = Date.now() + skew;

  const all = q.data?.designs ?? [];
  const mine = useMemo(() => {
    const keys = new Set((q.data?.myNames ?? []).map(nameKey));
    return all.filter((d) => [d.lead, d.co].some((x) => x && keys.has(nameKey(x))));
  }, [all, q.data]);
  const base = mineOnly ? mine : all;
  const leads = useMemo(() => [...new Set(all.flatMap((d) => [d.lead, d.co]).filter(Boolean) as string[])].sort(), [all]);
  const list = base
    .filter((d) => !category || d.category === category)
    .filter((d) => !health || d.health === health)
    .filter((d) => showDone || health === "COMPLETED" || isOpen(d))
    .filter((d) => !lead || d.lead === lead || d.co === lead)
    .filter((d) => !blockedOnly || d.blockReason)
    .filter((d) => !search || `${d.code} ${d.model} ${d.family ?? ""} ${d.lead ?? ""}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => HEALTH[a.health].order - HEALTH[b.health].order || b.daysLate - a.daysLate || a.code.localeCompare(b.code));

  const exportXlsx = async () => {
    setBusy(true);
    setExportError("");
    try {
      const r = await api.get("/api/designs/export.xlsx", { responseType: "blob", params: category ? { category } : {} });
      saveBlob(r.data as Blob, `PHOVA_design_follow_up_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e) {
      setExportError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorNote message={errorMessage(q.error)} />;
  const v = q.data;
  // The headline and the status chips follow the valve/pump filter, like the table below them.
  const inCategory = base.filter((d) => !category || d.category === category);
  const count = (h: Health) => inCategory.filter((d) => d.health === h).length;
  const blockedNow = inCategory.filter((d) => d.blockReason && isOpen(d)).length;
  const openCount = inCategory.filter(isOpen).length;
  const staleOpen = inCategory.filter((d) => d.stale && isOpen(d)).length;
  const delayedNow = count("DELAYED");
  const delayedText = openCount === 0 ? "No designs are open"
    : delayedNow === openCount ? `All ${openCount} open designs are delayed`
    : delayedNow === 0 ? `None of the ${openCount} open designs is delayed`
    : `${delayedNow} of ${openCount} open designs are delayed`;
  const staleMine = mineOnly ? mine.filter((d) => d.stale && d.canEdit).length : 0;

  if (!all.length) {
    return (
      <>
        <Empty title="No designs yet">
          {v.canManage ? "Import the design follow-up workbook to start. Each row becomes a design the team updates here every week." : "Your lead has not imported the design tracker yet."}
        </Empty>
        {v.canManage && (panel === "import" ? <TrackerImport onDone={() => setPanel("")} /> : (
          <button type="button" className="btn btn-primary mt-4" onClick={() => setPanel("import")}>Import the tracker</button>
        ))}
      </>
    );
  }

  return (
    <>
      {mineOnly ? (
        <>
          <h1 className="finding" style={{ fontSize: "clamp(24px,3.4vw,34px)" }}>
            {mine.length ? (staleMine ? `${plural(staleMine, "design")} need${staleMine === 1 ? "s" : ""} this week’s update.` : "Your designs are up to date.") : "No designs name you as lead or co-designer."}
          </h1>
          <p className="text-muted mt-1.5 max-w-[72ch]">
            Five minutes a week: open each design, type the stage %, move the forecast if the finish will change (and say why), and press Blocked when work stops.
            {!mine.length && ` The tracker is matched on “${v.myNames[0]}”; if it writes your name differently, ask an admin to set your name in the planning workbook.`}
          </p>
        </>
      ) : (
        <>
          <h1 className="finding" style={{ fontSize: "clamp(24px,3.4vw,34px)" }}>
            {delayedText}{blockedNow ? `, ${blockedNow} blocked right now` : ""}.
          </h1>
          <p className="text-muted mt-1.5 max-w-[80ch]">
            Status uses the tracker’s rules: at risk when progress is {pct(v.meta.settings.atRisk)} behind the time-based plan, delayed at {pct(v.meta.settings.delayed)} behind,
            past the planned finish, or a forecast more than {v.meta.settings.slipToleranceDays} days late.
            {staleOpen > 0 && ` ${staleOpen} of the open designs ${staleOpen === 1 ? "has" : "have"} had no update for over ${v.meta.settings.staleDays} days, so their status may be out of date.`}
            {v.lastImport && ` Last tracker import: ${v.lastImport.fileName}, ${fmtStamp(v.lastImport.uploadedAt)}.`}
          </p>
        </>
      )}

      <div className="flex flex-wrap gap-2 mt-5 items-center">
        {HEALTH_ORDER.map((h) => (
          <button key={h} type="button" aria-pressed={health === h} onClick={() => setHealth(health === h ? "" : h)}
            className={`rounded-full border px-3 py-1 text-[13px] ${health === h ? "border-ink bg-chip" : "border-line bg-panel"}`}>
            {HEALTH[h].label} <b className={h === "DELAYED" && count(h) ? "text-alert" : ""}>{count(h)}</b>
          </button>
        ))}
        <label className="flex items-center gap-1.5 text-[13px] ml-1">
          <input type="checkbox" checked={blockedOnly} onChange={(e) => setBlockedOnly(e.target.checked)} /> Blocked ({blockedNow})
        </label>
        <label className="flex items-center gap-1.5 text-[13px]">
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show completed
        </label>
      </div>
      <div className="flex flex-wrap gap-2 mt-3 items-center">
        <input type="search" placeholder="Search ID, model, lead" aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="flex-[0_1_220px]" />
        <select aria-label="Valves or pumps" value={category} onChange={(e) => setCategory(e.target.value as Category | "")}>
          <option value="">Valves and pumps</option>
          <option value="VALVE">Valves</option>
          <option value="PUMP">Pumps</option>
        </select>
        {!mineOnly && (
          <select aria-label="Engineer" value={lead} onChange={(e) => setLead(e.target.value)}>
            <option value="">All engineers</option>
            {leads.map((n) => <option key={n}>{n}</option>)}
          </select>
        )}
        <span className="inline-flex rounded-md border border-line-strong overflow-hidden ml-auto" role="group" aria-label="View">
          {(["table", "timeline"] as const).map((x) => (
            <button key={x} type="button" aria-pressed={view === x} onClick={() => setView(x)}
              className={`px-3 py-1.5 text-[13px] font-semibold ${view === x ? "bg-ink text-panel" : "bg-panel"}`}>{x === "table" ? "Table" : "Timeline"}</button>
          ))}
        </span>
        {!mineOnly && <button type="button" className="btn btn-small" disabled={busy} onClick={() => void exportXlsx()}>{busy ? "Preparing…" : "Export to Excel"}</button>}
        {v.canManage && !mineOnly && (
          <>
            <button type="button" className="btn btn-small" onClick={() => setPanel(panel === "import" ? "" : "import")}>Import tracker</button>
            <button type="button" className="btn btn-small" onClick={() => setPanel(panel === "add" ? "" : "add")}>Add design</button>
          </>
        )}
      </div>
      {exportError && <ErrorNote message={exportError} />}
      {panel === "import" && <TrackerImport onDone={() => setPanel("")} />}
      {panel === "add" && <AddDesign onDone={(id) => { setPanel(""); if (id) setOpen(id); }} />}

      {view === "timeline" ? (
        <div className="mt-4">
          {list.length ? <DesignTimeline designs={list} today={v.today} onOpen={(id) => { setView("table"); setOpen(id); }} /> : <Empty title="No designs match." />}
        </div>
      ) : (
        <div className="panel overflow-x-auto mt-4">
          <table>
            <thead>
              <tr>
                <th>Design</th><th>Lead</th><th>Stages ({DESIGN_STAGES.map((s) => STAGE_SHORT[s]).join(" · ")})</th><th className="text-right">Done / planned</th>
                <th>Status</th><th>Planned finish</th><th>Release / forecast</th><th className="text-right">Days late</th><th>Blocked by</th><th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {list.map((d) => (
                <Fragment key={d.id}>
                  <tr className={`cursor-pointer hover:bg-chip ${open === d.id ? "bg-chip" : ""}`} onClick={() => setOpen(open === d.id ? null : d.id)}
                    aria-expanded={open === d.id}>
                    <td className="min-w-[180px]">
                      <b className="font-semibold">{d.code}</b> {d.model}
                      <span className="block text-muted text-[12.5px]">{d.family}{d.stage ? ` · ${STAGE_LABEL[d.stage]}` : ""}</span>
                    </td>
                    <td className="whitespace-nowrap">{d.lead ?? <span className="text-muted">—</span>}{d.co && <span className="block text-muted text-[12.5px]">with {d.co}</span>}</td>
                    <td><StageBar d={d} /></td>
                    <td className="text-right whitespace-nowrap">{pct(d.progress)} <span className="text-muted">/ {pct(d.plannedPct)}</span></td>
                    <td className="whitespace-nowrap"><HealthFlag d={d} /></td>
                    <td className="whitespace-nowrap">{fmtDate(d.plannedFinish) || "—"}</td>
                    <td className="whitespace-nowrap">{finishShown(d) ? `${d.actualFinish ? "" : "fcst "}${fmtShort(finishShown(d))}` : <span className="text-muted">—</span>}</td>
                    <td className={`text-right whitespace-nowrap ${d.daysLate > 0 && isOpen(d) ? "text-alert font-semibold" : ""}`}>{d.daysLate || "—"}</td>
                    <td className="max-w-[220px]">{d.blockReason ? <span className="text-warn">{reasonLabel(v.meta, d.blockReason)}</span> : <span className="text-muted">—</span>}</td>
                    <td className={`whitespace-nowrap ${d.stale ? "text-warn" : "text-muted"}`}>{d.lastUpdate ? fmtShort(d.lastUpdate) : "never"}</td>
                  </tr>
                  {open === d.id && (
                    <tr><td colSpan={10} className="bg-paper p-0"><DesignPanel id={d.id} meta={v.meta} canManage={v.canManage} now={now} /></td></tr>
                  )}
                </Fragment>
              ))}
              {list.length === 0 && <tr><td colSpan={10} className="text-muted">No designs match.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
