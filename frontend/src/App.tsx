import { Navigate, Route, Routes } from "react-router";
import { useAuth } from "./lib/auth";
import Layout from "./components/Layout";
import LoginPage from "./pages/Login";
import OverviewPage from "./pages/Overview";
import MyTasksPage from "./pages/MyTasks";
import AssignmentsPage from "./pages/Assignments";
import LoadPage from "./pages/Load";
import TeamPage from "./pages/Team";
import DataPage from "./pages/Data";
import ReportsPage from "./pages/Reports";
import SettingsPage from "./pages/Settings";
import DesignsPage from "./pages/Designs";
import TimeLostPage from "./pages/TimeLost";

export default function App() {
  const { user, ready, canManage, isAdmin } = useAuth();
  // Engineers start on their weekly update, leads on where time is lost, the admin on the shared tracker.
  const home = isAdmin ? "/designs" : canManage ? "/time" : "/my-designs";
  if (!ready) return <p className="p-8 text-muted">Loading…</p>;
  if (!user) {
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to={home} replace />} />
        {!isAdmin && <Route path="my-designs" element={<DesignsPage key="mine" mineOnly />} />}
        <Route path="designs" element={<DesignsPage key="all" />} />
        <Route path="time" element={<TimeLostPage />} />
        <Route path="now" element={<OverviewPage />} />
        {!isAdmin && <Route path="tasks" element={<MyTasksPage />} />}
        {canManage && <Route path="assignments" element={<AssignmentsPage />} />}
        <Route path="load" element={<LoadPage />} />
        <Route path="team" element={<TeamPage />} />
        <Route path="data" element={<DataPage />} />
        <Route path="reports" element={<ReportsPage />} />
        {canManage && <Route path="settings" element={<SettingsPage />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
