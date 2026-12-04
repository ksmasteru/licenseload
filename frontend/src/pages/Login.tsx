import { useState, type FormEvent } from "react";
import { useAuth } from "../lib/auth";
import { errorMessage } from "../lib/api";
import { ErrorNote } from "../components/ui";

export default function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(username, password);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen grid place-items-center px-4">
      <div className="w-full max-w-sm">
        <p className="font-cond font-bold tracking-[0.08em] text-flow">PHOVA</p>
        <h1 className="heading text-4xl leading-tight mb-1">LicenseLoad</h1>
        <p className="text-muted mb-6">Take a license, release it, or join the line. Every wait is recorded with the project it blocked.</p>
        <form onSubmit={submit} className="panel p-5 grid gap-3">
          <label className="grid gap-1 text-sm">
            Username
            <input autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
          </label>
          <label className="grid gap-1 text-sm">
            Password
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && <ErrorNote message={error} />}
          <button className="btn btn-primary justify-center" disabled={busy}>
            {busy ? "Logging in…" : "Log in"}
          </button>
        </form>
      </div>
    </main>
  );
}
