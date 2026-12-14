import type { DelayReason, Design, DesignEvent, DesignMeta, Health, ReasonGroup, Stage } from "./types";
import { fmtDate } from "./format";

export const DESIGN_STAGES: Stage[] = ["CALC", "D3", "D2", "REVIEW", "MFG"];
export const PRODUCT_STAGES: Stage[] = ["PM", "RFQ", "PROTO"];

export const STAGE_LABEL: Record<Stage, string> = {
  CALC: "Calculation & Simulation",
  D3: "3D Design",
  D2: "2D Design",
  REVIEW: "Design Review",
  MFG: "Mfg Folder",
  PM: "PM Approval",
  RFQ: "Foundry RFQ",
  PROTO: "Prototype & Test",
};
export const STAGE_SHORT: Record<Stage, string> = {
  CALC: "Calc", D3: "3D", D2: "2D", REVIEW: "Review", MFG: "Mfg", PM: "PM", RFQ: "RFQ", PROTO: "Proto",
};

/** Status always shows its word next to the colour, never colour alone. */
export const HEALTH: Record<Health, { label: string; cls: string; order: number }> = {
  DELAYED: { label: "Delayed", cls: "flag flag-bad", order: 0 },
  AT_RISK: { label: "At risk", cls: "flag flag-meh", order: 1 },
  ON_HOLD: { label: "On hold", cls: "flag border border-line-strong", order: 2 },
  ON_TRACK: { label: "On track", cls: "flag bg-flow-soft text-flow", order: 3 },
  NOT_PLANNED: { label: "Not planned", cls: "flag", order: 4 },
  UPCOMING: { label: "Upcoming", cls: "flag", order: 5 },
  COMPLETED: { label: "Completed", cls: "flag text-ok", order: 6 },
};

/** Fixed colour per reason group, in the order the team listed them. Colour follows the group, never its rank. */
export const GROUP_COLOR: Record<ReasonGroup, string> = {
  REVIEWS: "var(--grp-1)",
  INPUTS: "var(--grp-2)",
  PLANNING: "var(--grp-3)",
  TOOLS: "var(--grp-4)",
  OTHER: "var(--grp-x)",
};
export const GROUP_LABEL: Record<ReasonGroup, string> = {
  REVIEWS: "Reviews & approvals",
  INPUTS: "Inputs & dependencies",
  PLANNING: "Planning & capacity",
  TOOLS: "Tools & rework",
  OTHER: "Other",
};

export const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 100)}%`);
export const days = (v: number) => `${Math.round(v)} ${Math.round(v) === 1 ? "day" : "days"}`;
/** "today", "yesterday" or "N days ago". */
export const ago = (v: number) => (Math.round(v) <= 0 ? "today" : Math.round(v) === 1 ? "yesterday" : `${days(v)} ago`);

export function reasonLabel(meta: DesignMeta | undefined, r: DelayReason | null | undefined): string {
  if (!r) return "";
  return meta?.reasons.find((x) => x.key === r)?.label ?? r;
}

export function reasonGroup(meta: DesignMeta | undefined, r: DelayReason): ReasonGroup {
  return meta?.reasons.find((x) => x.key === r)?.group ?? "OTHER";
}

/** Days between an instant and now, rounded down. */
export const daysSince = (iso: string | null, now: number) => (iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000)) : null);

export const isOpen = (d: Design) => d.health !== "COMPLETED";

/** Same comparison as the server: "M.Achnak", "m achnak" and "M. ACHNAK" match; accents are ignored. */
export const nameKey = (n: string) =>
  n.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The finish to show: the release date when done, otherwise the forecast if there is one. */
export const finishShown = (d: Design) => d.actualFinish ?? d.forecastFinish;

const FIELD_LABEL: Record<string, string> = {
  family: "Family", model: "Product / model", series: "Series", lead: "Design lead", co: "Co-designer", priority: "Priority",
  planned_start: "Planned start", planned_finish: "Planned finish", proto_planned: "Prototype test (planned)",
  proto_actual: "Prototype test (actual)", plan_calc: "Planned start of Calculation", plan_d3: "Planned start of 3D",
  plan_d2: "Planned start of 2D", plan_review: "Planned start of Review", plan_mfg: "Planned start of Mfg Folder",
};

const pctText = (v: string | null) => (v == null ? "0%" : v === "NA" ? "not applicable" : `${Math.round(Number(v) * 100)}%`);
const dateText = (v: string | null) => (v ? fmtDate(v) : "none");

/** One line describing a recorded change, for the history list. */
export function describe(e: DesignEvent, meta: DesignMeta | undefined): string {
  const st = e.stage ? STAGE_LABEL[e.stage] : "";
  switch (e.type) {
    case "IMPORTED": return e.stage ? `${st} at ${pctText(e.to)} in the imported tracker` : e.note ?? "Imported";
    case "CREATED": return "Added";
    case "PROGRESS": return e.from == null ? `${st} at ${pctText(e.to)}` : `${st}: ${pctText(e.from)} → ${pctText(e.to)}`;
    case "STARTED": return `Design started ${dateText(e.to)}`;
    case "RELEASED": return `Released (Mfg Folder done) ${dateText(e.to)}`;
    case "REOPENED": return "Reopened: no longer complete";
    case "BLOCKED": return `Blocked: ${reasonLabel(meta, e.reason)}`;
    case "UNBLOCKED": return `Work resumed${e.reason ? ` after ${reasonLabel(meta, e.reason).toLowerCase()}` : ""}`;
    case "FORECAST": {
      const later = e.from && e.to && e.to > e.from;
      return `Forecast finish ${dateText(e.from)} → ${dateText(e.to)}${later ? (e.reason ? `: ${reasonLabel(meta, e.reason)}` : " (no reason given)") : ""}`;
    }
    case "PLAN": return `${FIELD_LABEL[e.field ?? ""] ?? e.field}: ${e.from ?? "none"} → ${e.to ?? "none"}`;
    case "NOTE":
      if (e.field === "next_action") return "Next action updated";
      if (e.field === "comment") return "Comment updated";
      return "Weekly check: no change";
  }
}
