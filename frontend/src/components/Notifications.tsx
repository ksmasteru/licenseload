import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api } from "../lib/api";
import type { Inbox } from "../lib/types";
import { fmtStamp } from "../lib/format";

const canNotify = typeof window !== "undefined" && "Notification" in window;

/**
 * Bell with unread count. Checks every 10 seconds; new notifications also show as desktop notifications
 * when the person allowed them, so "Fluent desktop is free" reaches them even in another tab.
 */
export default function Notifications() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [permission, setPermission] = useState(canNotify ? Notification.permission : "denied");
  const seen = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const q = useQuery({
    queryKey: ["notifications"],
    queryFn: async () => (await api.get<Inbox>("/api/notifications")).data,
    refetchInterval: 10_000,
    refetchIntervalInBackground: true,
  });

  // Desktop notifications for anything newer than what this page has already seen.
  useEffect(() => {
    const items = q.data?.items ?? [];
    const newest = items[0]?.id ?? 0;
    if (seen.current === null) {
      seen.current = newest;
      return;
    }
    const fresh = items.filter((n) => n.id > (seen.current ?? 0) && !n.read);
    seen.current = Math.max(seen.current, newest);
    if (canNotify && Notification.permission === "granted") {
      for (const n of fresh.reverse()) {
        const note = new Notification(n.title, { body: n.body ?? undefined, tag: `licenseload-${n.id}` });
        note.onclick = () => {
          window.focus();
          if (n.link) navigate(n.link);
        };
      }
    }
    if (fresh.some((n) => n.kind.startsWith("LICENSE") || n.kind === "AUTO_RELEASED")) void qc.invalidateQueries({ queryKey: ["board"] });
  }, [q.data, navigate, qc]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const readAll = useMutation({
    mutationFn: async () => api.post("/api/notifications/read-all"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const readOne = useMutation({
    mutationFn: async (id: number) => api.post(`/api/notifications/${id}/read`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  async function enable() {
    if (!canNotify) return;
    setPermission(await Notification.requestPermission());
  }

  const unread = q.data?.unread ?? 0;
  return (
    <div className="relative" ref={box}>
      <button type="button" className="btn btn-small relative" aria-expanded={open} aria-label={`Notifications, ${unread} unread`} onClick={() => setOpen((o) => !o)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unread > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-alert text-on-accent text-[11px] leading-5 text-center">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-[min(360px,calc(100vw-24px))] panel shadow-lg z-20">
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-line">
            <b className="heading text-base">Notifications</b>
            {unread > 0 && <button type="button" className="btn btn-quiet btn-small" onClick={() => readAll.mutate()}>Mark all read</button>}
          </div>
          {canNotify && permission !== "granted" && (
            <div className="px-3.5 py-2.5 border-b border-line text-[13px] text-muted">
              {permission === "denied"
                ? "Desktop notifications are blocked for this site in your browser settings."
                : <>Get told when a license is free, even in another tab. <button type="button" className="text-flow underline" onClick={() => void enable()}>Turn on desktop notifications</button></>}
            </div>
          )}
          <ul className="max-h-[60vh] overflow-y-auto">
            {(q.data?.items ?? []).map((n) => (
              <li key={n.id} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  className={`w-full text-left px-3.5 py-2.5 hover:bg-chip ${n.read ? "" : "bg-flow-soft/50"}`}
                  onClick={() => { if (!n.read) readOne.mutate(n.id); if (n.link) navigate(n.link); setOpen(false); }}
                >
                  <span className={`block text-sm ${n.read ? "" : "font-semibold"}`}>{n.title}</span>
                  {n.body && <span className="block text-[13px] text-muted">{n.body}</span>}
                  <span className="block text-[12px] text-muted mt-0.5">{fmtStamp(n.createdAt)}</span>
                </button>
              </li>
            ))}
            {q.data?.items.length === 0 && <li className="px-3.5 py-4 text-sm text-muted">Nothing yet.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
