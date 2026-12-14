import { NavLink, Outlet } from "react-router";
import { useAuth } from "../lib/auth";
import Notifications from "./Notifications";

type Tab = { to: string; label: string; end?: boolean };

export default function Layout() {
  const { user, logout, canManage, isAdmin } = useAuth();
  // Design follow-up first. Admin is an IT account with no assignments; everyone else gets "My designs" and "My tasks", leads also "Assignments".
  const all: Tab[] = [
    ...(!isAdmin ? [{ to: "/my-designs", label: "My designs" }] : []),
    { to: "/designs", label: "Designs" },
    { to: "/time", label: "Where time goes" },
    ...(!isAdmin ? [{ to: "/tasks", label: "My tasks" }] : []),
    ...(canManage ? [{ to: "/assignments", label: "Assignments" }] : []),
    { to: "/now", label: "Who’s on what" },
    { to: "/load", label: "Planned load" },
    { to: "/team", label: "Team plan" },
    { to: "/data", label: "Data" },
    { to: "/reports", label: "Reports" },
    ...(canManage ? [{ to: "/settings", label: "Settings" }] : []),
  ];
  return (
    <>
      <header className="bg-panel border-b border-line sm:sticky top-0 z-10 pt-[env(safe-area-inset-top,0px)]">
        <div className="mx-auto max-w-[1240px] px-[clamp(14px,3vw,32px)]">
          <div className="flex flex-wrap items-end justify-between gap-4 pt-4">
            <div className="flex flex-wrap items-baseline gap-3">
              <b className="font-cond font-bold text-[15px] tracking-[0.08em] text-flow">PHOVA</b>
              <span className="heading text-[26px] leading-none">LicenseLoad</span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Notifications />
              <span className="text-muted">
                {user?.displayName} <span className="text-[12.5px]">({user?.role.toLowerCase()})</span>
              </span>
              <button type="button" className="btn btn-small" onClick={() => void logout()}>
                Log out
              </button>
            </div>
          </div>
          <nav className="flex gap-0.5 mt-3 overflow-x-auto" aria-label="Sections">
            {all.map((t) => (
              <NavLink
                key={t.to}
                to={t.to}
                end={t.end}
                className={({ isActive }) =>
                  `px-3.5 pt-2.5 pb-2.5 font-cond font-semibold text-base whitespace-nowrap border-b-[3px] ${isActive ? "text-ink border-flow" : "text-muted border-transparent hover:text-ink"}`
                }
              >
                {t.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] px-[clamp(14px,3vw,32px)] pt-7 pb-16">
        <Outlet />
      </main>
    </>
  );
}
