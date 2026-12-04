import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Calendar, License, Role, User } from "../lib/types";
import { ErrorNote, PanelHead, useToast } from "../components/ui";

export default function SettingsPage() {
  const { isAdmin } = useAuth();
  return (
    <>
      <h1 className="finding" style={{ fontSize: "clamp(24px,3.4vw,32px)" }}>Settings</h1>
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
