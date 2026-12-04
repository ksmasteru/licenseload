import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "../lib/api";
import type { ImportView, ParseResult, SheetPreview } from "../lib/types";
import { ErrorNote, PanelHead, useToast } from "./ui";

const NEED: Record<string, [string, boolean]> = {
  required: ["Required", true],
  license: ["Needed for license load", true],
  team: ["Needed for the team view", true],
  recommended: ["Recommended", false],
  optional: ["Optional", false],
};

/** Upload, check the guessed columns, import. The mapping is remembered per workbook layout on the server. */
export default function ImportWizard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);

  const sheet: SheetPreview | null = parsed ? parsed.sheets[sheetIndex] : null;

  async function preview(f: File, sheetName?: string, headerRow?: number) {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", f);
      const params = sheetName !== undefined && headerRow !== undefined ? { sheet: sheetName, headerRow } : undefined;
      const r = await api.post<ParseResult>("/api/imports/preview", form, { params });
      setFile(f);
      setParsed(r.data);
      setSheetIndex(r.data.bestSheet);
      setMapping(r.data.sheets[r.data.bestSheet].mapping);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function choose(f: File | undefined) {
    if (f) void preview(f);
  }

  function pickSheet(i: number) {
    setSheetIndex(i);
    setMapping(parsed!.sheets[i].mapping);
  }

  function setField(key: string, value: string) {
    setMapping((m) => {
      const next = { ...m };
      const col = value === "" ? undefined : Number(value);
      for (const [k, v] of Object.entries(next)) if (v === col && k !== key) delete next[k];
      if (col === undefined) delete next[key];
      else next[key] = col;
      return next;
    });
  }

  async function commit() {
    if (!file || !sheet) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("sheet", sheet.name);
      form.append("headerRow", String(sheet.headerRow));
      form.append("mapping", JSON.stringify(mapping));
      const r = await api.post<ImportView>("/api/imports", form);
      toast(`Imported ${r.data.rowCount} studies from ${r.data.fileName}. It is now the current plan.`);
      setParsed(null);
      setFile(null);
      await qc.invalidateQueries();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const status = useMemo(() => {
    if (!sheet) return { ok: false, text: "" };
    const missing = [mapping.start === undefined && "dates", mapping.license === undefined && "license load", mapping.engineer === undefined && "the team view"].filter(Boolean);
    return { ok: true, text: missing.length ? `Without that column, ${missing.join(" and ")} will be empty.` : "Ready to import." };
  }, [sheet, mapping]);

  if (!parsed || !sheet) {
    return (
      <div
        className={`rounded-[10px] border-2 border-dashed p-6 flex flex-wrap items-center justify-between gap-4 ${over ? "border-flow bg-flow-soft" : "border-line-strong bg-panel"}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files[0]); }}
      >
        <div>
          <h2 className="heading text-xl">Upload the planning workbook</h2>
          <p className="text-muted max-w-[60ch]">Any column layout works. You confirm which column holds the engineer, pump, license and dates. Columns you do not match are kept and shown.</p>
          {error && <ErrorNote message={error} />}
        </div>
        <label className={`btn btn-primary ${busy ? "opacity-50" : ""}`}>
          {busy ? "Reading the file…" : "Choose Excel file"}
          <input type="file" accept=".xlsx,.xlsm,.xls,.csv" className="sr-only" disabled={busy} onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </div>
    );
  }

  const used = new Set(Object.values(mapping));
  const extras = sheet.headers.filter((_, i) => !used.has(i));
  const firstValues = (col: number | undefined) =>
    col === undefined ? "" : sheet.preview.map((r) => r[col]).filter(Boolean).slice(0, 3).join(", ");

  return (
    <div className="panel">
      <PanelHead
        title="Match the columns"
        sub={sheet.savedMapping ? "This layout was matched before, so the same choices are filled in. Check them and import." : "Check which column holds each piece of information."}
      />
      <div className="px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 mb-3 text-sm">
          {parsed.sheets.length > 1 ? (
            <label className="inline-flex items-center gap-2">
              Sheet
              <select value={sheetIndex} onChange={(e) => pickSheet(Number(e.target.value))}>
                {parsed.sheets.map((s, i) => <option key={s.name} value={i}>{s.name} ({s.rowCount} rows)</option>)}
              </select>
            </label>
          ) : (
            <span>Sheet <b>{sheet.name}</b>, {sheet.rowCount} rows</span>
          )}
          <label className="inline-flex items-center gap-2">
            Column names are in row
            <input
              type="number" min={1} className="w-16" defaultValue={sheet.headerRow + 1} key={`${sheet.name}-${sheet.headerRow}`}
              onBlur={(e) => { const r = Number(e.target.value) - 1; if (r >= 0 && r !== sheet.headerRow && file) void preview(file, sheet.name, r); }}
            />
          </label>
          <span className="text-muted">{file?.name}</span>
        </div>
        <div className="overflow-x-auto">
          <table>
            <thead><tr><th>Information</th><th>Column in the file</th><th>First values</th></tr></thead>
            <tbody>
              {parsed.fields.map((f) => {
                const [label, important] = NEED[f.need];
                const col = mapping[f.key];
                return (
                  <tr key={f.key}>
                    <td className="align-middle"><b className="font-semibold">{f.label}</b><br /><span className={`text-xs ${important ? "text-alert" : "text-muted"}`}>{label}</span></td>
                    <td className="align-middle">
                      <select aria-label={`Column for ${f.label}`} value={col ?? ""} onChange={(e) => setField(f.key, e.target.value)} className="max-w-[230px]">
                        <option value="">Not in this file</option>
                        {sheet.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                      </select>
                    </td>
                    <td className="align-middle text-muted text-[12.5px] max-w-[280px] truncate">{firstValues(col) || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm"><b>Kept as extra information:</b> <span className="text-muted">{extras.join(", ") || "None"}</span></p>
        {error && <ErrorNote message={error} />}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line px-4 py-3">
        <span className="mr-auto text-[13.5px] text-muted">{status.text}</span>
        <button type="button" className="btn" onClick={() => setParsed(null)} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={() => void commit()} disabled={busy || !status.ok}>
          {busy ? "Importing…" : "Import"}
        </button>
      </div>
    </div>
  );
}
