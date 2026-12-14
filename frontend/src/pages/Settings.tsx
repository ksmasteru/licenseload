import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Calendar, DesignSettings, License, Role, Stage, User } from "../lib/types";
import { DESIGN_STAGES, STAGE_LABEL } from "../lib/designs";
import { ErrorNote, PanelHead, useToast } from "../components/ui";

export default function SettingsPage() {
  const { isAdmin } = useAuth();
  return (
    <>
      <h1 className="finding" style={{ fontSize: "clamp(24px,3.4vw,32px)" }}>Settings</h1>
      <DesignRules />
      <Licenses />
      {isAdmin && <Users />}
    </>
  );
}

function Licenses() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["licenses"], queryFn: async () => (await api.get<License[]>("/api/licenses")).data });
  const save = useMutation({
    mutationFn: async ({ id, body }: { id: number; body: Record<string, unknown> }) => (await api.patch<License>(`/api/licenses/${id}`, body)).data,
    onSuccess: async (l) => {
      toast(`${l.name} saved.`);
      await qc.invalidateQueries();
    },
    onError: (e) => toast(errorMessage(e)),
  });

  return (
    <section className="panel mt-5">
      <PanelHead title="Licenses" sub="Seats decide when a week counts as overbooked. The reminder asks “still in use?”; with no answer, the seat is released automatically." />
      {q.error && <div className="px-4"><ErrorNote message={errorMessage(q.error)} /></div>}
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr><th>License</th><th>Seats</th><th>Calendar</th><th>Reminder after (h)</th><th>Release after (h)</th><th>Run limit (h)</th><th>On the board</th></tr>
          </thead>
          <tbody>
            {(q.data ?? []).map((l) => (
              <tr key={l.id}>
                <td>
                  <b className="font-semibold">{l.name}</b> <span className="text-muted text-[12.5px]">{l.code}</span>
                  {l.discovered && <span className="flag flag-meh ml-1">Found in a workbook</span>}
                </td>
                <td>
                  <input type="number" min={1} className="w-16" defaultValue={l.seats ?? ""} placeholder="?" aria-label={`Seats for ${l.name}`}
                    onBlur={(e) => {
                      const v = e.target.value === "" ? null : Number(e.target.value);
                      if (v !== l.seats) save.mutate({ id: l.id, body: v === null ? { clearSeats: true } : { seats: v } });
                    }} />
                </td>
                <td>
                  <select value={l.calendar} aria-label={`Calendar for ${l.name}`} onChange={(e) => save.mutate({ id: l.id, body: { calendar: e.target.value as Calendar } })}>
                    <option value="OFFICE">Office hours</option>
                    <option value="ALWAYS">24/7</option>
                  </select>
                </td>
                <td><NumberCell value={l.reminderHours} label="Reminder hours" onSave={(v) => save.mutate({ id: l.id, body: { reminderHours: v } })} /></td>
                <td><NumberCell value={l.autoReleaseHours} label="Release hours" onSave={(v) => save.mutate({ id: l.id, body: { autoReleaseHours: v } })} /></td>
                <td>
                  <input type="number" min={1} className="w-16" defaultValue={l.maxRunHours ?? ""} placeholder="None" aria-label={`Run limit for ${l.name}`}
                    onBlur={(e) => {
                      const v = e.target.value === "" ? null : Number(e.target.value);
                      if (v !== l.maxRunHours) save.mutate({ id: l.id, body: v === null ? { clearMaxRunHours: true } : { maxRunHours: v } });
                    }} />
                </td>
                <td>
                  <input type="checkbox" checked={l.active} aria-label={`Show ${l.name} on the board`} onChange={(e) => save.mutate({ id: l.id, body: { active: e.target.checked } })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function NumberCell({ value, label, onSave }: { value: number; label: string; onSave: (v: number) => void }) {
  return (
    <input type="number" min={1} className="w-16" defaultValue={value} aria-label={label}
      onBlur={(e) => {
        const v = Number(e.target.value);
        if (v > 0 && v !== value) onSave(v);
      }} />
  );
}

function Users() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["users"], queryFn: async () => (await api.get<User[]>("/api/users")).data });
  const [form, setForm] = useState({ username: "", displayName: "", password: "", role: "ENGINEER" as Role });
  const [error, setError] = useState("");

  const update = useMutation({
    mutationFn: async ({ id, body }: { id: number; body: Record<string, unknown> }) => (await api.patch<User>(`/api/users/${id}`, body)).data,
    onSuccess: async (u) => {
      toast(`${u.displayName} saved.`);
      await qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e) => toast(errorMessage(e)),
  });

  async function create(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const r = await api.post<User>("/api/users", form);
      toast(`${r.data.displayName} can now log in as ${r.data.username}.`);
      setForm({ username: "", displayName: "", password: "", role: "ENGINEER" });
      await qc.invalidateQueries({ queryKey: ["users"] });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function resetPassword(u: User) {
    const password = window.prompt(`New password for ${u.displayName} (8 characters or more)`);
    if (password && password.length >= 8) update.mutate({ id: u.id, body: { password } });
    else if (password) toast("Passwords need 8 characters or more.");
  }

  return (
    <section className="panel mt-6">
      <PanelHead title="People" sub="Engineers use the board. Leads also manage licenses and imports. Admins also manage people. Fill in the name in the planning workbook when it is written differently, so the person’s planned studies show next to them." />
      <div className="overflow-x-auto">
        <table>
          <thead><tr><th>Name</th><th>Username</th><th>Name in the planning workbook</th><th>Role</th><th>Active</th><th></th></tr></thead>
          <tbody>
            {(q.data ?? []).map((u) => (
              <tr key={u.id}>
                <td>{u.displayName}</td>
                <td>{u.username}</td>
                <td>
                  <input
                    className="w-40" defaultValue={u.planningName ?? ""} placeholder={u.displayName}
                    aria-label={`Name in the planning workbook for ${u.displayName}`}
                    onBlur={(e) => { if (e.target.value.trim() !== (u.planningName ?? "")) update.mutate({ id: u.id, body: { planningName: e.target.value.trim() } }); }}
                  />
                </td>
                <td>
                  <select value={u.role} aria-label={`Role for ${u.displayName}`} onChange={(e) => update.mutate({ id: u.id, body: { role: e.target.value } })}>
                    <option value="ENGINEER">Engineer</option>
                    <option value="LEAD">Lead</option>
                    <option value="ADMIN">Admin</option>
                  </select>
                </td>
                <td><input type="checkbox" checked={u.active} aria-label={`${u.displayName} can log in`} onChange={(e) => update.mutate({ id: u.id, body: { active: e.target.checked } })} /></td>
                <td><button type="button" className="btn btn-small" onClick={() => resetPassword(u)}>Set password</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form onSubmit={create} className="border-t border-line px-4 py-3.5 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-[13px] text-muted">Name<input required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></label>
        <label className="grid gap-1 text-[13px] text-muted">Username<input required pattern="[a-zA-Z0-9._\-]+" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></label>
        <label className="grid gap-1 text-[13px] text-muted">Password<input required type="password" minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
        <label className="grid gap-1 text-[13px] text-muted">
          Role
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
            <option value="ENGINEER">Engineer</option>
            <option value="LEAD">Lead</option>
            <option value="ADMIN">Admin</option>
          </select>
        </label>
        <button className="btn btn-primary">Add person</button>
        {error && <ErrorNote message={error} />}
      </form>
    </section>
  );
}

/** The tracker's status rules: when a design is at risk or delayed, and how stage % add up to overall progress. */
function DesignRules() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["design-settings"], queryFn: async () => (await api.get<DesignSettings>("/api/designs/settings")).data });
  const [form, setForm] = useState<{ atRisk: string; delayed: string; slip: string; stale: string; weights: Record<string, string> } | null>(null);
  const save = useMutation({
    mutationFn: async (body: unknown) => (await api.put<DesignSettings>("/api/designs/settings", body)).data,
    onSuccess: () => {
      setForm(null);
      void qc.invalidateQueries({ queryKey: ["design-settings"] });
      void qc.invalidateQueries({ queryKey: ["designs"] });
      void qc.invalidateQueries({ queryKey: ["design-analysis"] });
      toast("Status rules saved. Every design's status is worked out again with them.");
    },
  });
  const s = q.data;
  if (!s) return null;
  const f = form ?? {
    atRisk: String(Math.round(s.atRisk * 100)), delayed: String(Math.round(s.delayed * 100)), slip: String(s.slipToleranceDays),
    stale: String(s.staleDays), weights: Object.fromEntries(DESIGN_STAGES.map((st) => [st, String(Math.round((s.weights[st] ?? 0) * 100))])),
  };
  const total = DESIGN_STAGES.reduce((a, st) => a + (Number(f.weights[st]) || 0), 0);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({
      atRisk: Number(f.atRisk) / 100, delayed: Number(f.delayed) / 100, slipToleranceDays: Number(f.slip), staleDays: Number(f.stale),
      weights: Object.fromEntries(DESIGN_STAGES.map((st) => [st, (Number(f.weights[st]) || 0) / 100])) as Record<Stage, number>,
    });
  };
  const num = (label: string, key: "atRisk" | "delayed" | "slip" | "stale", unit: string, hint: string) => (
    <label className="grid gap-1 text-[13px]">
      <span className="text-muted font-semibold">{label}</span>
      <span className="flex items-center gap-1.5"><input type="number" min={0} className="w-[80px]" value={f[key]} onChange={(e) => setForm({ ...f, [key]: e.target.value })} />{unit}</span>
      <span className="text-muted text-[12.5px]">{hint}</span>
    </label>
  );
  return (
    <section className="panel mt-5">
      <PanelHead title="Design status rules" sub="Taken from the tracker's Settings sheet at the first import. Used for every design's status." />
      <form onSubmit={submit} className="p-4 grid gap-4">
        <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
          {num("At risk when behind plan by", "atRisk", "%", "Progress compared with time elapsed.")}
          {num("Delayed when behind plan by", "delayed", "%", "Or past the planned finish.")}
          {num("Slip tolerance", "slip", "days", "Forecast later than this is delayed; 1 day or more is at risk.")}
          {num("Update is stale after", "stale", "days", "Shown in orange.")}
        </div>
        <fieldset className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(160px,1fr))]">
          <legend className="text-muted font-semibold text-[13px] mb-1">Stage weights (overall progress = weighted average; total {total}%)</legend>
          {DESIGN_STAGES.map((st) => (
            <label key={st} className="grid gap-1 text-[13px]">
              <span>{STAGE_LABEL[st]}</span>
              <span className="flex items-center gap-1.5"><input type="number" min={0} max={100} className="w-[80px]" value={f.weights[st]}
                onChange={(e) => setForm({ ...f, weights: { ...f.weights, [st]: e.target.value } })} />%</span>
            </label>
          ))}
        </fieldset>
        {save.error && <ErrorNote message={errorMessage(save.error)} />}
        <div><button className="btn btn-primary" disabled={save.isPending || !form}>Save rules</button></div>
      </form>
    </section>
  );
}
