// Entry of the design pages demo (npm run build:demo): the real app, with a strip on top to choose whose view to see.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { MemoryRouter, useNavigate } from "react-router";
import { AuthProvider } from "../src/lib/auth";
import { ToastProvider } from "../src/components/ui";
import App from "../src/App";
import { announceUser } from "./api";
import { DEMO_PEOPLE, demoUserId, setDemoUser } from "./server";
import "./demo.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 0, refetchOnWindowFocus: false, staleTime: 10_000 } },
});

// The lead, then three engineers whose designs show different situations.
const VIEWS = [
  { id: 1, label: "R. Chraibi, a lead" },
  ...DEMO_PEOPLE.filter((p) => [4, 2, 8].includes(p.id)).map((p) => ({ id: p.id, label: `${p.name}, engineer` })),
];

function DemoBar() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [who, setWho] = useState(demoUserId());
  const change = (id: number) => {
    setWho(id);
    setDemoUser(id);
    qc.clear();
    announceUser();
    navigate("/");
  };
  return (
    <div className="bg-ink text-panel text-[13.5px]">
      <div className="mx-auto max-w-[1240px] px-[clamp(14px,3vw,32px)] py-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="min-w-0 flex-[1_1_380px]">
          <b className="font-semibold">Demo with a made-up plan.</b> 23 designs, 11 people, about 12 weeks of weekly updates. Changes you make stay in this tab.
        </span>
        <label className="flex items-center gap-2">
          View as
          <select value={who} onChange={(e) => change(Number(e.target.value))} className="!text-ink !py-1">
            {VIEWS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={["/"]}>
            <DemoBar />
            <App />
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
