// The design pages demo (demo/server.ts): the made-up plan it generates, and the backend rules it repeats.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Analysis, DesignDetail, DesignsView, Health, Inbox } from "../src/lib/types";

type Server = typeof import("../demo/server");
let s: Server;

// The plan is generated when the module loads; a fresh import per test gives every test the same starting point.
beforeEach(async () => {
  vi.resetModules();
  s = await import("../demo/server");
});

const get = <T>(url: string, params?: Record<string, string>) => s.handle("GET", url, undefined, params) as T;
const post = <T>(url: string, body: unknown) => s.handle("POST", url, body) as T;
const designs = () => get<DesignsView>("/api/designs").designs;
const design = (code: string) => designs().find((d) => d.code === code)!;
const errorOf = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("expected the request to be refused");
};
const localDay = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const ENGINEER = 4; // H. Tazi: leads P-03, V-15, P-16 and co-designs P-06

describe("the made-up plan", () => {
  it("shows every status the tracker uses", () => {
    const counts: Partial<Record<Health, number>> = {};
    for (const d of designs()) counts[d.health] = (counts[d.health] ?? 0) + 1;
    expect(counts).toEqual({ COMPLETED: 5, ON_TRACK: 4, AT_RISK: 3, DELAYED: 7, ON_HOLD: 1, UPCOMING: 2, NOT_PLANNED: 1 });
  });

  it("gives each status for the reasons the rules say", () => {
    for (const d of designs()) {
      const behind = d.plannedPct == null ? 0 : d.plannedPct - d.progress;
      const slip = d.finishSlipDays ?? 0;
      const past = !!d.plannedFinish && localDay(0) > d.plannedFinish;
      if (d.health === "COMPLETED") expect(d.pct.MFG, d.code).toBe(1);
      if (d.health === "DELAYED") expect(past || slip > 5 || behind >= 0.25 - 2e-3, d.code).toBe(true);
      if (d.health === "AT_RISK") expect(!past && slip <= 5 && behind < 0.25 + 2e-3 && (slip > 0 || behind >= 0.1 - 2e-3), d.code).toBe(true);
      if (d.health === "ON_TRACK") expect(!past && slip <= 0 && behind < 0.1 + 2e-3, d.code).toBe(true);
      if (d.health === "ON_HOLD") expect(d.blockReason, d.code).toBe("ON_HOLD");
    }
  });

  it("tells the lead's story: four designs past their finish, three blocked, one with no update", () => {
    const t = get<Analysis>("/api/designs/analysis").totals;
    expect(t).toMatchObject({ designs: 23, open: 18, late: 4, blockedNow: 3, stale: 1, released: 5, notExplained: 1 });
    expect(design("P-14").stale).toBe(true); // its lead has no account, so nobody updates it
  });

  it("adds up: days blocked by reason make the total, and each blocked design counts its waits once", () => {
    const a = get<Analysis>("/api/designs/analysis");
    expect(a.totals.blockedDays).toBeCloseTo(a.reasons.reduce((x, r) => x + r.days, 0), 1);
    expect(a.reasons[0].reason).toBe("DESIGN_REVIEW");
    for (const r of a.reasons) expect(r.designs).toBeLessThanOrEqual(r.occurrences);
  });

  it("answers every request the design pages make", () => {
    for (const d of designs()) expect(get<DesignDetail>(`/api/designs/${d.id}`).history.length).toBeGreaterThan(0);
    const periods: Record<string, string>[] = [{}, { from: localDay(-30) }, { from: localDay(-90) }, { category: "VALVE" }, { category: "PUMP" }];
    for (const params of periods) {
      expect(get<Analysis>("/api/designs/analysis", params).stages).toHaveLength(5);
    }
    expect(get<Inbox>("/api/notifications").unread).toBe(3);
  });
});

describe("as an engineer", () => {
  beforeEach(() => s.setDemoUser(ENGINEER));

  it("can edit only their own designs", () => {
    expect(designs().filter((d) => d.canEdit).map((d) => d.code)).toEqual(["P-03", "P-06", "V-15", "P-16"]);
    expect(errorOf(() => post(`/api/designs/${design("P-07").id}/update`, { pct: {} }))).toMatch(/Only the design lead/);
  });

  it("records the weekly update, and a check with no change", () => {
    const d = design("P-06");
    const next = Math.min(1, (d.pct.D2 ?? 0) + 0.1);
    const r = post<DesignDetail>(`/api/designs/${d.id}/update`, { pct: { D2: String(next) } });
    expect(r.design.pct.D2).toBeCloseTo(next);
    expect(r.history[0]).toMatchObject({ type: "PROGRESS", stage: "D2" });
    const check = post<DesignDetail>(`/api/designs/${d.id}/update`, { pct: {} });
    expect(check.history[0]).toMatchObject({ type: "NOTE", field: "checked" });
  });

  it("must say why the finish moves later", () => {
    const d = design("P-06");
    const later = localDay(200);
    expect(errorOf(() => post(`/api/designs/${d.id}/update`, { forecastFinish: later }))).toBe("Say why the finish moves later.");
    const r = post<DesignDetail>(`/api/designs/${d.id}/update`, { forecastFinish: later, forecastReason: "SUPPLIER" });
    expect(r.design.health).toBe("DELAYED");
  });

  it("blocking tells the lead, and resuming records the time it lost", () => {
    const d = design("P-06");
    post(`/api/designs/${d.id}/block`, { reason: "INPUT_DATA", note: "Duty point not confirmed", since: localDay(-3) });
    const r = post<DesignDetail>(`/api/designs/${d.id}/unblock`, {});
    expect(r.design.timesBlocked).toBe(d.timesBlocked + 1);
    expect(r.design.blockedDays - d.blockedDays).toBeGreaterThan(2);
    s.setDemoUser(1);
    expect(get<Inbox>("/api/notifications").items[0].title).toBe("P-06 SPL 250-500 is blocked");
  });

  it("sees only their own row under people", () => {
    const a = get<Analysis>("/api/designs/analysis");
    expect(a.allPeople).toBe(false);
    expect(a.people.map((p) => p.name)).toEqual(["H. Tazi"]);
  });
});

describe("as a lead", () => {
  it("needs a reason to move a planned date", () => {
    const d = design("P-07");
    expect(errorOf(() => s.handle("PUT", `/api/designs/${d.id}/plan`, { plannedFinish: localDay(40), note: "" })))
      .toBe("Say why the planned start or finish changes.");
    const r = s.handle("PUT", `/api/designs/${d.id}/plan`, { plannedFinish: localDay(40), note: "Customer agreed a new date" }) as DesignDetail;
    expect(r.history[0]).toMatchObject({ type: "PLAN", field: "planned_finish", note: "Customer agreed a new date" });
  });

  it("can add a design, which starts upcoming", () => {
    const r = post<DesignDetail>("/api/designs", { code: "v-30", model: "GV DN400 PN16", lead: "S. Bennani", plannedStart: localDay(20), plannedFinish: localDay(90) });
    expect(r.design).toMatchObject({ code: "V-30", category: "VALVE", health: "UPCOMING" });
  });
});

describe("what the demo leaves out", () => {
  it("explains that import and export are turned off", () => {
    expect(errorOf(() => get("/api/designs/export.xlsx"))).toMatch(/turned off in this demo/);
    expect(errorOf(() => post("/api/designs/import/preview", {}))).toMatch(/turned off in this demo/);
  });
});
