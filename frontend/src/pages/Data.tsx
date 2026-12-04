import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { ImportView, License, StudiesView } from "../lib/types";
import { fmtDate, fmtStamp } from "../lib/format";
import ImportWizard from "../components/ImportWizard";
import { Empty, ErrorNote, Loading, PanelHead, useToast } from "../components/ui";

export default function DataPage() {
  const { canManage } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const studies = useQuery({ queryKey: ["studies"], queryFn: async () => (await api.get<StudiesView>("/api/studies")).data });
  const imports = useQuery({ queryKey: ["imports"], queryFn: async () => (await api.get<ImportView[]>("/api/imports")).data });
  const licenses = useQuery({ queryKey: ["licenses"], queryFn: async () => (await api.get<License[]>("/api/licenses")).data });
  const [issue, setIssue] = useState("all");
  const [q, setQ] = useState("");

  const activate = useMutation({
    mutationFn: async (id: number) => (await api.post<ImportView>(`/api/imports/${id}/activate`)).data,
    onSuccess: async (r) => {
      toast(`${r.fileName} is now the current plan.`);
      await qc.invalidateQueries();
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const licName = useMemo(() => new Map((licenses.data ?? []).map((l) => [l.code, l.name])), [licenses.data]);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (studies.data?.studies ?? []).filter((s) =>
      (issue === "all" || s.issues.includes(issue)) &&
      (!needle || [s.ref, s.pump, s.label, s.engineer, s.licenseText, s.category, s.status, ...Object.values(s.extras)].join(" ").toLowerCase().includes(needle)));
  }, [studies.data, issue, q]);

  if (studies.isLoading) return <Loading />;
  if (studies.error) return <ErrorNote message={errorMessage(studies.error)} />;
  const current = studies.data?.importBatch ?? null;
  const extraHeaders = current?.extraHeaders ?? [];
  const issues = Object.entries(current?.issueCounts ?? {}).sort((a, b) => b[1] - a[1]);

  return (
    <>
      {canManage ? <ImportWizard /> : <p className="text-muted">A lead uploads the planning workbook. You can see what was imported below.</p>}

      {current ? (
        <div className="panel mt-6">
          <PanelHead title="Current plan" sub={`Imported ${fmtStamp(current.uploadedAt)} by ${current.uploadedBy.displayName}`} />
          <dl className="grid grid-cols-1 sm:grid-cols-[max-content_1fr] gap-x-[18px] gap-y-1.5 px-4 py-3.5 text-sm">
            {([
              ["File", current.fileName],
              ["Sheet", `${current.sheetName}, column names in row ${current.headerRow + 1}`],
              ["Studies", String(current.rowCount)],
              ["File fingerprint (SHA-256)", current.sha256],
              ["Matched columns", Object.entries(current.mapping).map(([k, v]) => `${k}: ${v}`).join("; ")],
              ["Extra columns kept", extraHeaders.join(", ") || "None"],
            ] as [string, string][]).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="[overflow-wrap:anywhere]">{v}</dd></div>
            ))}
          </dl>
        </div>
      ) : (
        <div className="mt-6"><Empty title="No plan imported yet">{canManage ? "Upload the planning workbook above." : "Ask a lead to upload the planning workbook."}</Empty></div>
      )}

      {current && (
        <section className="mt-8">
          <h2 className="heading text-xl">Rows</h2>
          <p className="text-muted mt-1 mb-3 max-w-[75ch]">Rows with gaps are still kept. Filter by a gap to see which rows need fixing in the workbook.</p>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={issue === "all"} onClick={() => setIssue("all")} className={`rounded-full border px-3 py-1 text-[13px] ${issue === "all" ? "border-ink bg-chip" : "border-line bg-panel"}`}>All rows {current.rowCount}</button>
              {issues.map(([k, n]) => (
                <button key={k} type="button" aria-pressed={issue === k} onClick={() => setIssue(k)} className={`rounded-full border px-3 py-1 text-[13px] ${issue === k ? "border-ink bg-chip" : "border-line bg-panel"}`}>
                  {k} <b className="text-alert font-semibold">{n}</b>
                </button>
              ))}
            </div>
            <input type="search" placeholder="Search rows" aria-label="Search rows" value={q} onChange={(e) => setQ(e.target.value)} className="min-w-[220px]" />
          </div>
          <div className="panel overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th className="text-right">Row</th><th>ID</th><th>Pump</th><th>Study</th><th>Description</th><th>Priority</th><th>Engineer</th><th>License</th><th>Finish</th>
                  <th className="text-right">Effort (days)</th><th>Status</th><th>Gaps</th>
                  {extraHeaders.map((h) => <th key={h} className="text-muted">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {list.slice(0, 500).map((s) => (
                  <tr key={s.id}>
                    <td className="text-right">{s.rowNumber}</td>
                    <td className="whitespace-nowrap">{s.ref}</td>
                    <td className="whitespace-nowrap">{s.pump}{s.pumpId && s.pumpId !== s.pump ? ` (${s.pumpId})` : ""}</td>
                    <td>{s.label || s.category}</td>
                    <td className="text-muted">{s.description}</td>
                    <td className="whitespace-nowrap">{s.priority}</td>
                    <td className="whitespace-nowrap">{s.engineer}</td>
                    <td className="whitespace-nowrap">{s.licenses.map((c) => licName.get(c) ?? c).join(", ")}</td>
                    <td className="whitespace-nowrap">{fmtDate(s.finish)}</td>
                    <td className="text-right">{s.effortDays ?? ""}</td>
                    <td>{s.status}</td>
                    <td>{s.issues.map((i) => <span key={i} className="flag flag-meh">{i}</span>)}</td>
                    {extraHeaders.map((h) => <td key={h} className="text-muted min-w-[140px]">{s.extras[h] ?? ""}</td>)}
                  </tr>
                ))}
                {list.length === 0 && <tr><td colSpan={12 + extraHeaders.length} className="text-muted">No rows match.</td></tr>}
              </tbody>
            </table>
          </div>
          {list.length > 500 && <p className="text-muted mt-2">Showing the first 500 of {list.length} rows.</p>}
        </section>
      )}

      <section className="mt-8">
        <h2 className="heading text-xl">Upload history</h2>
        <p className="text-muted mt-1 mb-3 max-w-[75ch]">Every import is kept unchanged with a fingerprint of its file, so a report can be traced to the exact workbook it came from.</p>
        <div className="panel overflow-x-auto">
          <table>
            <thead><tr><th>Imported</th><th>File</th><th>Sheet</th><th className="text-right">Studies</th><th>By</th><th>Fingerprint</th><th></th></tr></thead>
            <tbody>
              {(imports.data ?? []).map((i) => (
                <tr key={i.id}>
                  <td className="whitespace-nowrap">{fmtStamp(i.uploadedAt)}</td>
                  <td>{i.fileName}</td>
                  <td>{i.sheetName}</td>
                  <td className="text-right">{i.rowCount}</td>
                  <td>{i.uploadedBy.displayName}</td>
                  <td className="text-muted text-[12.5px]" title={i.sha256}>{i.sha256.slice(0, 16)}…</td>
                  <td className="whitespace-nowrap">
                    {i.active ? <span className="flag">Current plan</span> : canManage ? (
                      <button type="button" className="btn btn-small" disabled={activate.isPending} onClick={() => activate.mutate(i.id)}>Make current</button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {imports.data?.length === 0 && <tr><td colSpan={7} className="text-muted">No imports yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
