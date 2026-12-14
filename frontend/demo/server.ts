// Demo server: the backend's design rules (DesignRules), history replay (DesignHistory), views (DesignService) and
// analysis (DesignAnalysisService), ported to run in the browser on a made-up plan. Dates are relative to today.
import type {
  Analysis, AuthResponse, BoardView, Category, DelayReason, Design, DesignDetail, DesignEvent, DesignEventType, DesignMeta,
  DesignSettings, DesignsView, Health, Inbox, License, NotificationItem, PersonRow, ReasonGroup, ReasonRow, Role, Stage, StageRow,
  StuckRow, User,
} from "../src/lib/types";

export class DemoError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
const bad = (m: string) => new DemoError(400, m);

// ------------------------------------------------------------------ constants

const DAY = 86_400_000;
const HOUR = 3_600_000;
const EPS = 1e-9;
const DESIGN: Stage[] = ["CALC", "D3", "D2", "REVIEW", "MFG"];
const ALL: Stage[] = [...DESIGN, "PM", "RFQ", "PROTO"];
const LABEL: Record<Stage, string> = {
  CALC: "Calculation & Simulation", D3: "3D Design", D2: "2D Design", REVIEW: "Design Review", MFG: "Mfg Folder",
  PM: "PM Approval", RFQ: "Foundry RFQ", PROTO: "Prototype & Test",
};
const GROUP_LABEL: Record<ReasonGroup, string> = {
  REVIEWS: "Reviews & approvals", INPUTS: "Inputs & dependencies", PLANNING: "Planning & capacity", TOOLS: "Tools & rework", OTHER: "Other",
};
const REASONS: { key: DelayReason; label: string; group: ReasonGroup }[] = [
  { key: "DESIGN_REVIEW", label: "Waiting for design review or committee", group: "REVIEWS" },
  { key: "APPROVAL", label: "Waiting for PM approval or sign-off", group: "REVIEWS" },
  { key: "INPUT_DATA", label: "Missing input data or specifications", group: "INPUTS" },
  { key: "OTHER_TEAM", label: "Waiting on another team", group: "INPUTS" },
  { key: "SUPPLIER", label: "Waiting for foundry or supplier", group: "INPUTS" },
  { key: "TEST_RESULTS", label: "Waiting for prototype test results", group: "INPUTS" },
  { key: "OTHER_WORK", label: "Engineer busy on other work", group: "PLANNING" },
  { key: "UNDERESTIMATED", label: "More work than estimated", group: "PLANNING" },
  { key: "ABSENCE", label: "Holiday or absence", group: "PLANNING" },
  { key: "ORGANISATION", label: "Organisation change", group: "PLANNING" },
  { key: "ON_HOLD", label: "Put on hold", group: "PLANNING" },
  { key: "LICENSE", label: "Waiting for a software license", group: "TOOLS" },
  { key: "REWORK", label: "Rework after review", group: "TOOLS" },
  { key: "TECHNICAL", label: "Technical problem", group: "TOOLS" },
  { key: "OTHER", label: "Other", group: "OTHER" },
];
const reasonInfo = (r: DelayReason) => REASONS.find((x) => x.key === r)!;
const FILE = "Global_Design_Follow_Up_v2.xlsx";

// ------------------------------------------------------------------ dates (UTC days, as the server)

const pad = (n: number) => String(n).padStart(2, "0");
const local = new Date();
const TODAY = `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`;
const t0 = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const day = (k: number) => isoDay(t0(TODAY) + k * DAY);
const at = (k: number, h = 9) => t0(TODAY) + k * DAY + h * HOUR;
const daysBetween = (a: string, b: string) => Math.round((t0(b) - t0(a)) / DAY);
const offset = (d: string) => daysBetween(TODAY, d);
const nowMs = () => Date.now();
const stamp = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString());
const round3 = (v: number) => Math.round(v * 1000) / 1000;
const round1 = (v: number) => Math.round(v * 10) / 10;

const IMPORT_DAY = -84;
const IMPORT_AT = at(IMPORT_DAY, 10);
const AS_OF = day(IMPORT_DAY - 3);

// ------------------------------------------------------------------ people

interface U { id: number; username: string; displayName: string; role: Role }
const USERS: U[] = [
  { id: 1, username: "rchraibi", displayName: "R. Chraibi", role: "LEAD" },
  { id: 2, username: "yamrani", displayName: "Y. Amrani", role: "ENGINEER" },
  { id: 3, username: "sbennani", displayName: "S. Bennani", role: "ENGINEER" },
  { id: 4, username: "htazi", displayName: "H. Tazi", role: "ENGINEER" },
  { id: 5, username: "nidrissi", displayName: "N. Idrissi", role: "ENGINEER" },
  { id: 6, username: "malaoui", displayName: "M. Alaoui", role: "ENGINEER" },
  { id: 7, username: "oelfassi", displayName: "O. El Fassi", role: "ENGINEER" },
  { id: 8, username: "lberrada", displayName: "L. Berrada", role: "ENGINEER" },
  { id: 9, username: "kziani", displayName: "K. Ziani", role: "ENGINEER" },
  { id: 10, username: "alahlou", displayName: "A. Lahlou", role: "ENGINEER" },
];
export const DEMO_PEOPLE = USERS.map((u) => ({ id: u.id, name: u.displayName, role: u.role }));
const LEAD = USERS[0];
const userRef = (id: number) => ({ id, displayName: USERS.find((u) => u.id === id)?.displayName ?? "Someone" });
const key = (n: string | null | undefined) =>
  (n ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const accountFor = (name: string) => USERS.find((u) => key(u.displayName) === key(name));

let me: U = LEAD;
let loggedOut = false;
const isManager = () => me.role !== "ENGINEER";
const myKeys = () => new Set([key(me.displayName)]);

export function setDemoUser(id: number) {
  me = USERS.find((u) => u.id === id) ?? LEAD;
  loggedOut = false;
}
export const demoUserId = () => me.id;
const userView = (u: U): User => ({ id: u.id, username: u.username, displayName: u.displayName, role: u.role, active: true, planningName: null });
export const currentAuth = (): AuthResponse | null =>
  loggedOut ? null : { accessToken: "demo", expiresIn: 900, user: userView(me) };

// ------------------------------------------------------------------ settings

const settings: DesignSettings = {
  atRisk: 0.1, delayed: 0.25, slipToleranceDays: 5, staleDays: 14,
  weights: { CALC: 0.1, D3: 0.3, D2: 0.3, REVIEW: 0.2, MFG: 0.1 }, updatedAt: null,
};
const meta = (): DesignMeta => ({
  stages: ALL.map((s) => ({ key: s, label: LABEL[s], design: DESIGN.includes(s) })),
  reasons: REASONS.map((r) => ({ ...r, groupLabel: GROUP_LABEL[r.group] })),
  settings,
});

// ------------------------------------------------------------------ records

type Pct = Record<Stage, number | null>;
interface Row {
  id: number; code: string; category: Category; family: string | null; model: string; series: string | null;
  lead: string | null; co: string | null; priority: string | null;
  plannedStart: string | null; plannedFinish: string | null; plan: Partial<Record<Stage, string>>;
  actualStart: string | null; forecastFinish: string | null; actualFinish: string | null;
  protoPlanned: string | null; protoActual: string | null;
  pct: Pct;
  blockReason: DelayReason | null; blockSince: number | null; blockNote: string | null;
  nextAction: string | null; comment: string | null; lastUpdate: number | null;
}
interface Ev {
  id: number; designId: number; at: number; effective: number; type: DesignEventType; stage: Stage | null; field: string | null;
  from: string | null; to: string | null; reason: DelayReason | null; note: string | null; by: number;
}
const rows: Row[] = [];
const evs: Ev[] = [];
let evSeq = 1;
function ev(d: Row, type: DesignEventType, by: number, atMs: number, eff: number, x: Partial<Ev> = {}) {
  evs.push({ id: evSeq++, designId: d.id, at: atMs, effective: eff, type, stage: null, field: null, from: null, to: null, reason: null, note: null, by, ...x });
}
const fmtPct = (v: number | null | undefined) => (v == null ? "NA" : String(Math.round(v * 10000) / 10000));
function parsePct(v: string | null | undefined): number | null {
  if (v == null || !v.trim()) return null;
  const s = v.trim();
  const percent = s.endsWith("%");
  let x = Number(percent ? s.slice(0, -1).trim() : s);
  if (isNaN(x)) return null;
  if (percent || x > 1) x = x / 100;
  return x < 0 || x > 1 ? null : x;
}

// ------------------------------------------------------------------ rules (DesignRules)

function progressOf(pct: Pct) {
  let num = 0, den = 0;
  for (const s of DESIGN) {
    const p = pct[s];
    if (p == null) continue;
    const w = settings.weights[s] ?? 0;
    num += w * p;
    den += w;
  }
  return den <= 0 ? 0 : num / den;
}
function completed(pct: Pct) {
  const mfg = pct.MFG;
  if (mfg != null) return mfg >= 1 - EPS;
  return DESIGN.some((s) => pct[s] != null) && progressOf(pct) >= 1 - EPS;
}
function currentStage(pct: Partial<Record<Stage, number | null>>): Stage | null {
  for (const s of DESIGN) {
    const p = pct[s];
    if (p != null && p < 1 - EPS) return s;
  }
  return null;
}
function plannedPct(today: string, start: string | null, finish: string | null) {
  if (!start || !finish) return null;
  const span = Math.max(1, daysBetween(start, finish));
  return Math.max(0, Math.min(1, daysBetween(start, today) / span));
}
interface Result {
  progress: number; plannedPct: number | null; stage: Stage | null; completed: boolean; health: Health;
  startSlip: number | null; finishSlip: number | null; daysLate: number;
}
function evaluate(d: Row, today: string): Result {
  const progress = progressOf(d.pct);
  const done = completed(d.pct);
  const planned = plannedPct(today, d.plannedStart, d.plannedFinish);
  const startSlip = d.plannedStart && d.actualStart ? daysBetween(d.plannedStart, d.actualStart) : null;
  const finish = done ? d.actualFinish : d.forecastFinish;
  const finishSlip = d.plannedFinish && finish ? daysBetween(d.plannedFinish, finish) : null;
  let daysLate = 0;
  if (d.plannedFinish) {
    daysLate = done ? Math.max(0, finishSlip ?? 0) : Math.max(0, daysBetween(d.plannedFinish, today), finishSlip ?? 0);
  }
  let health: Health;
  if (done) health = "COMPLETED";
  else if (d.blockReason === "ON_HOLD") health = "ON_HOLD";
  else if (!d.plannedStart || !d.plannedFinish) health = "NOT_PLANNED";
  else if (today < d.plannedStart && progress <= EPS) health = "UPCOMING";
  else {
    const behind = progress - (planned ?? 0);
    const slip = finishSlip ?? 0;
    if (today > d.plannedFinish || slip > settings.slipToleranceDays || behind <= -settings.delayed + EPS) health = "DELAYED";
    else if (slip > 0 || behind <= -settings.atRisk + EPS) health = "AT_RISK";
    else health = "ON_TRACK";
  }
  return { progress, plannedPct: planned, stage: done ? null : currentStage(d.pct), completed: done, health, startSlip, finishSlip, daysLate };
}

// ------------------------------------------------------------------ history (DesignHistory)

interface Block { reason: DelayReason | null; from: number; to: number; open: boolean }
interface Slip { reason: DelayReason | null; at: number; days: number }
interface Span { stage: Stage; from: number; to: number | null; fromKnown: boolean; toKnown: boolean }
interface History { blocks: Block[]; slips: Slip[]; spans: Span[]; lastProgress: number | null; current: Span | null }
const blockDays = (b: Block) => (b.to - b.from) / DAY;
const spanDays = (s: Span, now: number) => ((s.to ?? now) - s.from) / DAY;
const spanKnown = (s: Span) => s.fromKnown && s.toKnown && s.to != null;

function replay(list: Ev[], applicable: Stage[], now: number): History {
  const ordered = [...list].sort((a, b) => a.effective - b.effective || a.id - b.id);
  const pct: Partial<Record<Stage, number>> = {};
  for (const s of DESIGN) if (applicable.includes(s)) pct[s] = 0;
  const blocks: Block[] = [], slips: Slip[] = [], spans: Span[] = [];
  let open: Block | null = null;
  let span: Span | null = null;
  let started = false, released = false;
  let lastProgress: number | null = null;
  const close = (t: number, known: boolean) => {
    if (span) spans.push({ ...span, to: t, toKnown: known });
    span = null;
  };
  const move = (cur: Stage | null, t: number, known: boolean) => {
    if (span && span.stage === cur) return;
    close(t, known);
    span = cur == null ? null : { stage: cur, from: t, to: null, fromKnown: known, toKnown: false };
  };
  for (const e of ordered) {
    const t = e.effective;
    switch (e.type) {
      case "BLOCKED":
        if (open) blocks.push({ ...open, to: t, open: false });
        open = { reason: e.reason, from: t, to: t, open: true };
        break;
      case "UNBLOCKED":
        if (open) blocks.push({ ...open, to: t, open: false });
        open = null;
        break;
      case "FORECAST":
        if (e.from && e.to && e.to > e.from) slips.push({ reason: e.reason, at: t, days: daysBetween(e.from, e.to) });
        break;
      case "RELEASED":
        released = true;
        if (open) blocks.push({ ...open, to: t, open: false });
        open = null;
        close(t, false);
        break;
      case "REOPENED":
        released = false;
        break;
      case "STARTED":
        if (!started) {
          started = true;
          move(currentStage(pct), t, true);
        }
        break;
      case "PROGRESS":
      case "IMPORTED": {
        const v = parsePct(e.to);
        if (!e.stage || v == null || !(e.stage in pct)) break;
        const before = pct[e.stage]!;
        pct[e.stage] = v;
        if (e.type === "PROGRESS" && v > before) lastProgress = t;
        if (!started && v > 0) started = true;
        if (started && !released) move(currentStage(pct), t, e.type === "PROGRESS");
        break;
      }
      default:
        break;
    }
  }
  if (open) blocks.push({ ...(open as Block), to: Math.max(now, (open as Block).from), open: true });
  if (span) spans.push(span);
  const kept = spans.filter((s) => s.to == null || s.to > s.from);
  const last = kept[kept.length - 1];
  return { blocks, slips, spans: kept, lastProgress, current: last && last.to == null ? last : null };
}

function unionDays(intervals: [number, number][], from: number, to: number) {
  const clipped = intervals.map(([a, b]) => [Math.max(a, from), Math.min(b, to)] as [number, number]).filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let ms = 0, a: number | null = null, b: number | null = null;
  for (const [x, y] of clipped) {
    if (b == null || x > b) {
      if (b != null && a != null) ms += b - a;
      a = x;
      b = y;
    } else if (y > b) b = y;
  }
  if (a != null && b != null) ms += b - a;
  return ms / DAY;
}

// ------------------------------------------------------------------ views (DesignService)

interface State { d: Row; r: Result; h: History; evs: Ev[] }
const applicable = (d: Row) => DESIGN.filter((s) => d.pct[s] != null);
function state(d: Row, now: number): State {
  const list = evs.filter((e) => e.designId === d.id);
  return { d, r: evaluate(d, TODAY), h: replay(list, applicable(d), now), evs: list };
}
const isMine = (d: Row, mine: Set<string>) => (!!d.lead && mine.has(key(d.lead))) || (!!d.co && mine.has(key(d.co)));

function view(s: State, now: number): Design {
  const { d, r, h } = s;
  const pct: Partial<Record<Stage, number>> = {};
  for (const st of ALL) if (d.pct[st] != null) pct[st] = d.pct[st]!;
  const blocked = h.blocks.reduce((a, b) => a + blockDays(b), 0);
  const cur = h.current;
  const inStage = !!cur && cur.stage === r.stage;
  const stale = !r.completed && (d.lastUpdate == null || Math.floor((now - d.lastUpdate) / DAY) > settings.staleDays);
  return {
    id: d.id, code: d.code, category: d.category, family: d.family, model: d.model, series: d.series, lead: d.lead, co: d.co,
    priority: d.priority, plannedStart: d.plannedStart, plannedFinish: d.plannedFinish, planStages: { ...d.plan },
    actualStart: d.actualStart, forecastFinish: d.forecastFinish, actualFinish: d.actualFinish, protoPlanned: d.protoPlanned,
    protoActual: d.protoActual, pct, progress: round3(r.progress), plannedPct: r.plannedPct == null ? null : round3(r.plannedPct),
    stage: r.stage, health: r.health, startSlipDays: r.startSlip, finishSlipDays: r.finishSlip, daysLate: r.daysLate,
    blockReason: d.blockReason, blockSince: stamp(d.blockSince), blockNote: d.blockNote, blockedDays: round3(blocked),
    timesBlocked: h.blocks.length, inStageSince: inStage ? stamp(cur!.from) : null, inStageKnown: inStage && cur!.fromKnown,
    lastProgress: stamp(h.lastProgress), nextAction: d.nextAction, comment: d.comment, lastUpdate: stamp(d.lastUpdate), stale,
    canEdit: isManager() || isMine(d, myKeys()),
  };
}
const eventView = (e: Ev): DesignEvent => ({
  id: e.id, at: new Date(e.at).toISOString(), effective: new Date(e.effective).toISOString(), type: e.type, stage: e.stage, field: e.field,
  from: e.from, to: e.to, reason: e.reason, note: e.note, by: userRef(e.by),
});

function list(): DesignsView {
  const now = nowMs();
  return {
    serverTime: new Date(now).toISOString(), today: TODAY, meta: meta(), designs: rows.map((d) => view(state(d, now), now)),
    canManage: isManager(), myNames: [me.displayName], lastImport: {
      id: 1, fileName: FILE, sha256: "9f2c4e0b7a1d8e35c6b0f4a2d91e7c58b3a6f0e2d4c8b1a7e9f3d5c2b0a4e6f8", uploadedAt: new Date(IMPORT_AT).toISOString(),
      uploadedBy: userRef(LEAD.id), created: rows.length - 1, updated: 0, issues: [],
    },
  };
}
function detail(id: number): DesignDetail {
  const d = find(id);
  const now = nowMs();
  const s = state(d, now);
  const history = [...s.evs].sort((a, b) => a.effective - b.effective || a.id - b.id).reverse().map(eventView);
  return { design: view(s, now), history };
}
function find(id: number) {
  const d = rows.find((x) => x.id === id);
  if (!d) throw new DemoError(404, "Design not found.");
  return d;
}

// ------------------------------------------------------------------ changes (DesignService)

const blank = (s: unknown) => (typeof s === "string" && s.trim() ? s.trim() : null);
const person = (s: unknown) => {
  const v = blank(s);
  return v == null || /^(na|n\/a)$/i.test(v) ? null : v;
};
function editable(id: number) {
  const d = find(id);
  if (!isManager() && !isMine(d, myKeys())) throw new DemoError(403, `Only the design lead, the co-designer or a lead can update ${d.code}.`);
  return d;
}
const inbox = new Map<number, NotificationItem[]>();
let noteSeq = 100;
function notify(userId: number, title: string, body: string, link: string, ago = 0) {
  const items = inbox.get(userId) ?? [];
  items.unshift({ id: noteSeq++, createdAt: new Date(nowMs() - ago).toISOString(), kind: "DESIGN_BLOCKED", title, body, link, read: false });
  inbox.set(userId, items);
}

interface UpdateBody {
  pct?: Partial<Record<Stage, string>>; forecastFinish?: string | null; forecastReason?: DelayReason | null; forecastNote?: string | null;
  nextAction?: string | null; comment?: string | null;
}
function update(id: number, req: UpdateBody) {
  const d = editable(id);
  const now = nowMs();
  const wasDone = completed(d.pct);
  const out: [DesignEventType, Partial<Ev>, number?][] = [];
  if (req.pct) {
    const next = { ...d.pct };
    for (const [s, v] of Object.entries(req.pct) as [Stage, string][]) {
      if (v == null) continue;
      const na = v.trim().toUpperCase() === "NA";
      const nv = na ? null : parsePct(v);
      if (nv == null && !na) throw bad(`Progress for ${LABEL[s]} must be 0 to 100%, or NA.`);
      if (fmtPct(next[s]) !== fmtPct(nv)) {
        out.push(["PROGRESS", { stage: s, from: fmtPct(next[s]), to: fmtPct(nv) }]);
        next[s] = nv;
      }
    }
    if (DESIGN.every((s) => next[s] == null)) throw bad("At least one design stage must apply.");
    d.pct = next;
  }
  if (!d.actualStart && progressOf(d.pct) > 0) {
    out.push(["STARTED", { to: TODAY }]);
    d.actualStart = TODAY;
  }
  if (req.forecastFinish && req.forecastFinish !== d.forecastFinish) {
    const base = d.forecastFinish ?? d.plannedFinish;
    const later = !!base && req.forecastFinish > base;
    const note = blank(req.forecastNote);
    if (later && !req.forecastReason) throw bad("Say why the finish moves later.");
    if (later && req.forecastReason === "OTHER" && !note) throw bad("Describe why the finish moves later.");
    out.push(["FORECAST", { from: base, to: req.forecastFinish, reason: later ? req.forecastReason ?? null : null, note }]);
    d.forecastFinish = req.forecastFinish;
  }
  const isDone = completed(d.pct);
  if (isDone && !wasDone) {
    out.push(["RELEASED", { to: TODAY }]);
    d.actualFinish = TODAY;
    d.blockReason = null; d.blockSince = null; d.blockNote = null;
  } else if (!isDone && wasDone) {
    out.push(["REOPENED", { from: d.actualFinish }]);
    d.actualFinish = null;
  }
  const next = req.nextAction == null ? null : req.nextAction.trim();
  if (next != null && next !== (d.nextAction ?? "")) {
    out.push(["NOTE", { field: "next_action", note: next }]);
    d.nextAction = blank(next);
  }
  const comment = req.comment == null ? null : req.comment.trim();
  if (comment != null && comment !== (d.comment ?? "")) {
    out.push(["NOTE", { field: "comment", note: comment }]);
    d.comment = blank(comment);
  }
  if (!out.length) out.push(["NOTE", { field: "checked", note: "Checked: no change this week." }]);
  for (const [type, x] of out) ev(d, type, me.id, now, now, x);
  d.lastUpdate = now;
  return detail(id);
}

function block(id: number, req: { reason?: DelayReason; note?: string; since?: string }) {
  const d = editable(id);
  const now = nowMs();
  const note = blank(req.note);
  if (!req.reason) throw bad("Choose why the design is blocked.");
  if (req.reason === "OTHER" && !note) throw bad("Describe what is blocking the design.");
  if (completed(d.pct)) throw new DemoError(409, "This design is released.");
  let since = now;
  if (req.since) {
    if (req.since > TODAY) throw bad("The date it stopped cannot be in the future.");
    if (req.since < day(-90)) throw bad("The date it stopped can be at most 90 days ago.");
    since = req.since === TODAY ? now : t0(req.since);
  }
  if (d.blockSince != null && since < d.blockSince) {
    throw bad(`It is already recorded as blocked since ${isoDay(d.blockSince)}; the new reason can start on that day or later.`);
  }
  ev(d, "BLOCKED", me.id, now, since, { reason: req.reason, note });
  d.blockReason = req.reason; d.blockSince = since; d.blockNote = note;
  d.lastUpdate = now;
  if (me.id !== LEAD.id) notify(LEAD.id, `${d.code} ${d.model} is blocked`, reasonInfo(req.reason).label + (note ? `: ${note}` : ""), `/designs?open=${d.id}`);
  return detail(id);
}

function unblock(id: number) {
  const d = editable(id);
  if (!d.blockReason) throw new DemoError(409, "This design is not blocked.");
  const now = nowMs();
  ev(d, "UNBLOCKED", me.id, now, now, { reason: d.blockReason });
  d.blockReason = null; d.blockSince = null; d.blockNote = null;
  d.lastUpdate = now;
  return detail(id);
}

type PlanBody = Record<string, unknown> & { planStages?: Partial<Record<Stage, string>> };
function plan(id: number, req: PlanBody) {
  if (!isManager()) throw new DemoError(403, "Only a lead can change the plan.");
  const d = find(id);
  const now = nowMs();
  const note = blank(req.note);
  const str = (k: string) => (typeof req[k] === "string" ? (req[k] as string) : null);
  const ps = str("plannedStart"), pf = str("plannedFinish");
  const baseline = (!!ps && ps !== d.plannedStart && !!d.plannedStart) || (!!pf && pf !== d.plannedFinish && !!d.plannedFinish);
  if (baseline && !note) throw bad("Say why the planned start or finish changes.");
  const s2 = ps ?? d.plannedStart, f2 = pf ?? d.plannedFinish;
  if (s2 && f2 && f2 < s2) throw bad("The planned finish is before the planned start.");
  const change = (field: string, old: string | null, value: string | null | undefined, set: (v: string | null) => void, isText: boolean) => {
    if (value == null) return;
    const v = isText ? blank(value) : value;
    if (v === old || (!isText && !v)) return;
    set(v);
    ev(d, "PLAN", me.id, now, now, { field, from: old, to: v, note });
  };
  change("family", d.family, str("family"), (v) => (d.family = v), true);
  if (blank(req.model)) change("model", d.model, str("model"), (v) => (d.model = v ?? d.model), true);
  change("series", d.series, str("series"), (v) => (d.series = v), true);
  change("lead", d.lead, req.lead == null ? null : person(req.lead) ?? "", (v) => (d.lead = v), true);
  change("co", d.co, req.co == null ? null : person(req.co) ?? "", (v) => (d.co = v), true);
  change("priority", d.priority, str("priority"), (v) => (d.priority = v), true);
  change("planned_start", d.plannedStart, ps, (v) => (d.plannedStart = v), false);
  change("planned_finish", d.plannedFinish, pf, (v) => (d.plannedFinish = v), false);
  change("proto_planned", d.protoPlanned, str("protoPlanned"), (v) => (d.protoPlanned = v), false);
  change("proto_actual", d.protoActual, str("protoActual"), (v) => (d.protoActual = v), false);
  for (const [s, v] of Object.entries(req.planStages ?? {}) as [Stage, string][]) {
    if (DESIGN.includes(s)) change(`plan_${s.toLowerCase()}`, d.plan[s] ?? null, v, (x) => { if (x) d.plan[s] = x; }, false);
  }
  return detail(id);
}

function create(req: Record<string, unknown>) {
  if (!isManager()) throw new DemoError(403, "Only a lead can add designs.");
  const code = String(req.code ?? "").trim().toUpperCase();
  if (!code || !blank(req.model)) throw bad("Give the design an ID and a product / model.");
  if (rows.some((d) => d.code === code)) throw new DemoError(409, `A design with ID ${code} already exists.`);
  const ps = blank(req.plannedStart), pf = blank(req.plannedFinish);
  if (ps && pf && pf < ps) throw bad("The planned finish is before the planned start.");
  const na = new Set((req.notApplicable as Stage[] | undefined) ?? []);
  if (DESIGN.every((s) => na.has(s))) throw bad("At least one design stage must apply.");
  const now = nowMs();
  const d = newRow(code, String(req.model).trim());
  Object.assign(d, { family: blank(req.family), series: blank(req.series), lead: person(req.lead), co: person(req.co), plannedStart: ps, plannedFinish: pf });
  for (const s of ALL) d.pct[s] = na.has(s) ? null : 0;
  d.lastUpdate = now;
  ev(d, "CREATED", me.id, now, now, { note: "Added in the app" });
  return detail(d.id);
}

// ------------------------------------------------------------------ analysis (DesignAnalysisService)

function analyse(fromParam: string | undefined, category: Category | null): Analysis {
  const now = nowMs();
  const states = rows.filter((d) => !category || d.category === category).map((d) => state(d, now));
  const all = states.flatMap((s) => s.evs);
  const firstEvent = all.length ? Math.min(...all.map((e) => e.effective)) : now;
  const tracked = all.filter((e) => e.at !== IMPORT_AT).map((e) => e.at);
  const from = fromParam || isoDay(firstEvent);
  const to = TODAY;
  if (from > to) throw bad("The start of the period is after its end.");
  const pFrom = t0(from), pTo = now;
  const inPeriod = (t: number) => t >= pFrom && t < pTo;

  // time lost by cause
  const days = new Map<DelayReason, number>();
  const counts = new Map<DelayReason, number[]>(); // occurrences, designs, openNow, slipCount
  const slipDays = new Map<DelayReason, number>();
  const c = (r: DelayReason) => { if (!counts.has(r)) counts.set(r, [0, 0, 0, 0]); return counts.get(r)!; };
  for (const s of states) {
    const byReason = new Map<DelayReason, [number, number][]>();
    for (const b of s.h.blocks) {
      if (!b.reason || !(b.to > pFrom) || !(b.from < pTo)) continue;
      byReason.set(b.reason, [...(byReason.get(b.reason) ?? []), [b.from, b.to]]);
      c(b.reason)[0]++;
    }
    for (const [r, iv] of byReason) {
      const dd = unionDays(iv, pFrom, pTo);
      if (dd <= 0) continue;
      days.set(r, (days.get(r) ?? 0) + dd);
      c(r)[1]++;
    }
    if (s.d.blockReason && !s.r.completed) c(s.d.blockReason)[2]++;
    for (const x of s.h.slips) {
      if (!x.reason || !inPeriod(x.at)) continue;
      c(x.reason)[3]++;
      slipDays.set(x.reason, (slipDays.get(x.reason) ?? 0) + x.days);
    }
  }
  const reasons: ReasonRow[] = [];
  for (const r of REASONS) {
    const cc = counts.get(r.key) ?? [0, 0, 0, 0];
    const dd = days.get(r.key) ?? 0;
    const sd = slipDays.get(r.key) ?? 0;
    if (!cc[0] && !cc[2] && !cc[3] && !dd) continue;
    reasons.push({
      reason: r.key, label: r.label, group: r.group, groupLabel: GROUP_LABEL[r.group], occurrences: cc[0], days: round1(dd),
      avgDays: cc[0] ? round1(dd / cc[0]) : 0, designs: cc[1], openNow: cc[2], slipCount: cc[3], slipDays: sd,
    });
  }
  reasons.sort((a, b) => b.days - a.days || b.slipDays - a.slipDays);

  // where open designs are
  const started = (s: State) => !!s.d.actualStart || s.r.progress > 0;
  const avg = (v: number[]) => (v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : null);
  const stages: StageRow[] = DESIGN.map((stage) => {
    let open = 0, overdue = 0, blocked = 0, daysOverdue = 0;
    const ages: number[] = [], known: number[] = [], planned: number[] = [];
    for (const s of states) {
      for (const sp of s.h.spans) if (sp.stage === stage && spanKnown(sp)) known.push(spanDays(sp, now));
      const p = plannedDays(s.d, stage);
      if (p != null) planned.push(p);
      if (s.r.completed || s.r.stage !== stage || !started(s)) continue;
      open++;
      if (s.d.blockReason) blocked++;
      if (s.d.plannedFinish && TODAY > s.d.plannedFinish) {
        overdue++;
        daysOverdue += daysBetween(s.d.plannedFinish, TODAY);
      }
      const cur = s.h.current;
      if (cur && cur.stage === stage && cur.fromKnown) ages.push(spanDays(cur, now));
    }
    return {
      stage, label: LABEL[stage], open, overdue, daysOverdue, blockedNow: blocked, avgAgeDays: avg(ages), ageKnown: ages.length,
      avgKnownDays: avg(known), knownCount: known.length, avgPlannedDays: avg(planned),
    };
  });

  const stuck: StuckRow[] = states
    .filter((s) => !s.r.completed && started(s) && (s.r.daysLate > 0 || !!s.d.blockReason))
    .sort((a, b) => b.r.daysLate - a.r.daysLate || a.d.code.localeCompare(b.d.code))
    .slice(0, 15)
    .map((s) => {
      const cur = s.h.current;
      const inStage = !!cur && cur.stage === s.r.stage;
      return {
        id: s.d.id, code: s.d.code, model: s.d.model, lead: s.d.lead, stage: s.r.stage, inStageDays: inStage ? round1(spanDays(cur!, now)) : 0,
        inStageKnown: inStage && cur!.fromKnown, daysLate: s.r.daysLate, health: s.r.health, blockReason: s.d.blockReason,
        blockDays: s.d.blockSince == null ? null : round1((now - s.d.blockSince) / DAY),
        daysSinceProgress: s.h.lastProgress == null ? null : round1((now - s.h.lastProgress) / DAY),
      };
    });

  // people
  const names = new Map<string, string>();
  for (const s of states) for (const n of [s.d.lead, s.d.co]) if (n && !names.has(key(n))) names.set(key(n), n);
  let people: PersonRow[] = [];
  for (const [k, name] of names) {
    let active = 0, coActive = 0, late = 0, released = 0, onTime = 0, daysLate = 0, blocked = 0;
    const finishSlips: number[] = [];
    const byReason = new Map<DelayReason, number>();
    let sinceUpdate: number | null = null;
    for (const s of states) {
      const lead = !!s.d.lead && key(s.d.lead) === k;
      const co = !!s.d.co && key(s.d.co) === k;
      if (!lead && !co) continue;
      if (!s.r.completed && s.r.health !== "UPCOMING") {
        if (lead) active++; else coActive++;
        if (s.d.lastUpdate != null) {
          const dd = Math.floor((now - s.d.lastUpdate) / DAY);
          sinceUpdate = sinceUpdate == null ? dd : Math.max(sinceUpdate, dd);
        }
      }
      if (!lead) continue;
      if (!s.r.completed && s.d.plannedFinish && TODAY > s.d.plannedFinish) {
        late++;
        daysLate += daysBetween(s.d.plannedFinish, TODAY);
      }
      if (s.r.completed && s.d.actualFinish && inPeriod(t0(s.d.actualFinish))) {
        released++;
        if (s.r.daysLate <= settings.slipToleranceDays) onTime++;
        if (s.r.finishSlip != null) finishSlips.push(s.r.finishSlip);
      }
      const iv = new Map<DelayReason, [number, number][]>();
      for (const b of s.h.blocks) if (b.reason) iv.set(b.reason, [...(iv.get(b.reason) ?? []), [b.from, b.to]]);
      for (const [r, list] of iv) {
        const dd = unionDays(list, pFrom, pTo);
        blocked += dd;
        byReason.set(r, (byReason.get(r) ?? 0) + dd);
      }
    }
    const top = [...byReason.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    people.push({
      name, hasAccount: !!accountFor(name), active, coActive, late, daysLate, released, releasedOnTime: onTime,
      avgSlip: finishSlips.length ? round1(finishSlips.reduce((a, b) => a + b, 0) / finishSlips.length) : null,
      blockedDays: round1(blocked), topReason: top, daysSinceUpdate: sinceUpdate, stale: sinceUpdate != null && sinceUpdate > settings.staleDays,
    });
  }
  people.sort((a, b) => b.late - a.late || b.daysLate - a.daysLate || a.name.localeCompare(b.name));
  if (!isManager()) people = people.filter((p) => myKeys().has(key(p.name)));

  // totals
  let open = 0, late = 0, blockedNow = 0, stale = 0, released = 0, onTime = 0, daysLateTotal = 0, unexplained = 0, notExplained = 0;
  for (const s of states) {
    if (!s.r.completed) {
      open++;
      if (s.d.plannedFinish && TODAY > s.d.plannedFinish) {
        late++;
        daysLateTotal += daysBetween(s.d.plannedFinish, TODAY);
      }
      if (s.d.blockReason) blockedNow++;
      if (s.d.lastUpdate == null || Math.floor((now - s.d.lastUpdate) / DAY) > settings.staleDays) stale++;
    } else if (s.d.actualFinish && s.d.actualFinish >= from && s.d.actualFinish <= to) {
      released++;
      if (s.r.daysLate <= settings.slipToleranceDays) onTime++;
    }
    unexplained += s.h.slips.filter((x) => !x.reason && inPeriod(x.at)).reduce((a, x) => a + x.days, 0);
    if (!s.r.completed && s.r.daysLate > 0 && !s.d.blockReason && !s.h.slips.some((x) => x.reason) && !s.h.blocks.length) notExplained++;
  }
  const blockedDays = reasons.reduce((a, r) => a + r.days, 0);
  const slipTotal = reasons.reduce((a, r) => a + r.slipDays, 0);
  return {
    serverTime: new Date(now).toISOString(), from, to, category,
    totals: {
      designs: states.length, open, late, daysLate: daysLateTotal, blockedNow, stale, released, releasedOnTime: onTime,
      blockedDays: round1(blockedDays), slipDays: slipTotal + unexplained, slipDaysUnexplained: unexplained, notExplained,
    },
    reasons, stages, stuck, people, allPeople: isManager(), trackedSince: tracked.length ? new Date(Math.min(...tracked)).toISOString() : null,
    settings,
  };
}

function plannedDays(d: Row, stage: Stage): number | null {
  if (d.pct[stage] == null || !d.plan[stage]) return null;
  const start = d.plan[stage]!;
  let end: string | null = null;
  let after = false;
  for (const s of DESIGN) {
    if (s === stage) { after = true; continue; }
    if (after && d.pct[s] != null && d.plan[s]) { end = d.plan[s]!; break; }
  }
  end = end ?? d.plannedFinish;
  if (!end || end < start) return null;
  return daysBetween(start, end);
}

// ------------------------------------------------------------------ board (only what the Blocked form needs)

const LICENSES: [string, string, number][] = [["RES-01", "CFX / BladeGen", 2], ["RES-02", "SolidWorks Flow Simulation", 2], ["RES-03", "Fluent desktop", 2], ["RES-04", "Fluent HPC", 1]];
function board(): BoardView {
  const now = nowMs();
  return {
    serverTime: new Date(now).toISOString(),
    licenses: LICENSES.map(([code, name, seats], i) => {
      const license: License = { id: i + 1, code, name, seats, calendar: code === "RES-04" ? "ALWAYS" : "OFFICE", reminderHours: 4, autoReleaseHours: 6, maxRunHours: code === "RES-04" ? 36 : null, active: true, discovered: false };
      const used = i === 3 ? 1 : i === 0 ? 2 : 1;
      const sessions = Array.from({ length: used }, (_, j) => ({
        id: i * 10 + j, user: userRef(2 + ((i + j) % 9)), pump: "OTC 125-43", stage: "CFD", startedAt: new Date(now - (2 + j) * HOUR).toISOString(),
        confirmedAt: new Date(now - HOUR).toISOString(), reminderAt: null, autoReleaseAt: null, runLimitAt: null,
      }));
      const queue = i === 3 ? [{ id: 900, user: userRef(9), pump: "MSV 50-8", stage: "Calculation & Simulation", since: new Date(now - 5 * HOUR).toISOString() }] : [];
      return { license, seats, free: Math.max(0, seats - used), sessions, queue, watcherIds: [] };
    }),
  };
}

// ------------------------------------------------------------------ the made-up plan

function newRow(code: string, model: string): Row {
  const d: Row = {
    id: rows.length + 1, code, category: code.startsWith("V") ? "VALVE" : code.startsWith("P") ? "PUMP" : "OTHER", family: null, model,
    series: null, lead: null, co: null, priority: null, plannedStart: null, plannedFinish: null, plan: {}, actualStart: null,
    forecastFinish: null, actualFinish: null, protoPlanned: null, protoActual: null,
    pct: Object.fromEntries(ALL.map((s) => [s, 0])) as Pct, blockReason: null, blockSince: null, blockNote: null, nextAction: null,
    comment: null, lastUpdate: null,
  };
  rows.push(d);
  return d;
}

interface Stop { s: number; d: number; r: DelayReason; n: string }
interface Spec {
  code: string; family: string; model: string; series: string; lead: string; co?: string; prio: string;
  ps?: number; dur?: number[]; na?: Stage[]; lag?: number; pace?: number | number[]; blocks?: Stop[];
  trackerSlip?: number; stop?: number; added?: number; next?: string; comment?: string;
  keepForecast?: boolean;      // the engineer has not moved the forecast yet, though behind
}

const PUMP = [21, 35, 28, 14, 14];
const VALVE = [10, 21, 21, 10, 10];
const SPECS: Spec[] = [
  { code: "P-01", family: "End-suction pump", model: "OTC 65-32", series: "OTC", lead: "Y. Amrani", prio: "High", ps: -250, pace: 0.98 },
  { code: "V-02", family: "Gate valve", model: "GV DN150 PN16", series: "GV", lead: "S. Bennani", prio: "Medium", ps: -168, lag: 4, pace: 1.08 },
  { code: "P-03", family: "End-suction pump", model: "OTC 80-26", series: "OTC", lead: "H. Tazi", co: "Y. Amrani", prio: "High", ps: -178, lag: 3, pace: 1.08,
    blocks: [{ s: -66, d: 12, r: "DESIGN_REVIEW", n: "Review committee moved to the next monthly slot" }] },
  { code: "V-04", family: "Check valve", model: "Swing check DN200 PN25", series: "SC", lead: "N. Idrissi", prio: "Medium", ps: -112, pace: 0.9 },
  { code: "V-05", family: "Butterfly valve", model: "BFV DN300 PN10", series: "BFV", lead: "L. Berrada", prio: "Medium", ps: -104, pace: 1.0,
    blocks: [{ s: -61, d: 7, r: "LICENSE", n: "SolidWorks Flow Simulation, both seats taken" }] },
  { code: "P-06", family: "Split-case pump", model: "SPL 250-500", series: "SPL", lead: "M. Alaoui", co: "H. Tazi", prio: "High", ps: -63,
    dur: [28, 42, 35, 14, 14], pace: [0.6, 0.85, 1, 1, 1], next: "Finish the volute 3D and send the casting model to the foundry methods team" },
  { code: "P-07", family: "End-suction pump", model: "OTC 125-43", series: "OTC", lead: "Y. Amrani", prio: "High", ps: -120, pace: [1.05, 1.3, 1.1, 1, 1],
    blocks: [
      { s: -52, d: 9, r: "LICENSE", n: "Fluent HPC: one seat, three runs in the queue" },
      { s: -11, d: 0, r: "TECHNICAL", n: "Casing FEA above the stress limit at 1.5× test pressure" },
    ],
    next: "Add a rib at the discharge flange and rerun the FEA before the review",
    comment: "Hydraulics fine after the CFD runs (head 1% over target at BEP); only the casing is open." },
  { code: "P-08", family: "Multistage pump", model: "MSV 50-8", series: "MSV", lead: "K. Ziani", prio: "Medium", ps: -82, dur: [21, 42, 35, 14, 14], pace: 1.15,
    blocks: [{ s: -47, d: 15, r: "INPUT_DATA", n: "Customer duty points and NPSH margin not confirmed" }],
    next: "Diffuser 3D, then stage stack-up" },
  { code: "P-09", family: "End-suction pump", model: "OTC 200-43", series: "OTC", lead: "O. El Fassi", co: "M. Alaoui", prio: "High", ps: -122, pace: 1.1,
    trackerSlip: 14, blocks: [{ s: -21, d: 0, r: "DESIGN_REVIEW", n: "Waiting for the review committee slot on the 20th" }],
    next: "Present the review pack; drawings are ready", comment: "Customer order depends on this release." },
  { code: "V-10", family: "Globe valve", model: "Globe DN100 PN40", series: "GL", lead: "N. Idrissi", prio: "Medium", ps: -38, pace: [0.8, 0.95, 1, 1, 1],
    next: "2D general arrangement and parts list" },
  { code: "V-11", family: "Ball valve", model: "Ball valve DN80 PN40", series: "BV", lead: "L. Berrada", prio: "Low", ps: -27, pace: 1.15, keepForecast: true,
    next: "Seat and stem 3D" },
  { code: "V-12", family: "Gate valve", model: "GV DN300 PN25", series: "GV", lead: "S. Bennani", co: "L. Berrada", prio: "Medium", ps: -57, pace: 1.2,
    blocks: [{ s: -33, d: 11, r: "OTHER_WORK", n: "Pulled onto the OTC 200-43 customer order" }], next: "Body and bonnet 3D" },
  { code: "P-13", family: "Vertical turbine pump", model: "VTP 350", series: "VTP", lead: "A. Lahlou", prio: "Medium", ps: -66, dur: [28, 49, 35, 14, 14], pace: 1.05, keepForecast: true,
    blocks: [{ s: -36, d: 9, r: "SUPPLIER", n: "Foundry feasibility check for the bowl casting" }], next: "Bowl 3D with the foundry's draft angles" },
  { code: "P-14", family: "End-suction pump", model: "OTC 100-32", series: "OTC", lead: "I. Kettani", prio: "Low", ps: -130, pace: 1.1, trackerSlip: 7, stop: IMPORT_DAY,
    comment: "Waiting for an account in the app: updates go through the lead." },
  { code: "V-15", family: "Check valve", model: "Dual-plate check DN250 PN16", series: "DPC", lead: "H. Tazi", prio: "Medium", ps: -46, pace: 1.1, keepForecast: true,
    blocks: [{ s: -19, d: 6, r: "ABSENCE", n: "Annual leave" }], next: "Plate and spring 3D" },
  { code: "P-16", family: "End-suction pump", model: "OTC 150-35", series: "OTC", lead: "H. Tazi", co: "O. El Fassi", prio: "High", ps: -152,
    pace: [1, 1.15, 1.25, 1.4, 1],
    blocks: [
      { s: -77, d: 11, r: "REWORK", n: "Rework after design review: volute wall thickness" },
      { s: -42, d: 16, r: "APPROVAL", n: "Waiting for PM sign-off on the impeller trim" },
    ],
    next: "Manufacturing folder: machining drawings for the casing", comment: "Review actions closed; trim approved at 285 mm." },
  { code: "P-17", family: "Split-case pump", model: "SPL 300-560", series: "SPL", lead: "M. Alaoui", prio: "Medium", ps: -24, dur: [28, 42, 35, 14, 14], pace: 0.9,
    blocks: [{ s: -9, d: 0, r: "ON_HOLD", n: "On hold until the customer confirms the order" }] },
  { code: "V-18", family: "Butterfly valve", model: "BFV DN600 PN10", series: "BFV", lead: "K. Ziani", prio: "Medium", ps: 11 },
  { code: "P-19", family: "End-suction pump", model: "OTC 250-43", series: "OTC", lead: "A. Lahlou", co: "Y. Amrani", prio: "Medium", ps: 23 },
  { code: "V-20", family: "Gate valve", model: "Knife gate DN200 PN10", series: "KG", lead: "L. Berrada", prio: "Low" },
  { code: "P-21", family: "Multistage pump", model: "MSV 80-6", series: "MSV", lead: "O. El Fassi", prio: "Medium", ps: -29, dur: [21, 42, 35, 14, 14], pace: 0.8,
    added: -31, next: "Hydraulic selection of the first stage" },
  { code: "P-22", family: "End-suction pump", model: "OTC 50-35", series: "OTC", lead: "Y. Amrani", prio: "Medium", ps: -62, dur: [14, 28, 21, 10, 10], pace: 1.0,
    blocks: [{ s: -27, d: 8, r: "TEST_RESULTS", n: "Waiting for the bench test of the OTC 65-32 impeller" }], next: "2D drawings of the casing" },
  { code: "V-23", family: "Globe valve", model: "Globe DN50 PN63", series: "GL", lead: "S. Bennani", prio: "Low", ps: -24, na: ["CALC"], pace: 0.95,
    comment: "No calculation: scaled from the DN100 PN40 design." },
];

function build(sp: Spec) {
  const d = newRow(sp.code, sp.model);
  Object.assign(d, { family: sp.family, series: sp.series, lead: sp.lead, co: sp.co ?? null, priority: sp.prio });
  const ok = DESIGN.filter((s) => !sp.na?.includes(s));
  for (const s of sp.na ?? []) d.pct[s] = null;
  const dur = sp.dur ?? (d.category === "VALVE" ? VALVE : PUMP);
  const owner = accountFor(sp.lead)?.id ?? LEAD.id;
  let pf = 0;
  if (sp.ps != null) {
    let k = sp.ps;
    DESIGN.forEach((s, i) => { if (ok.includes(s)) { d.plan[s] = day(k); k += dur[i]; } });
    pf = k;
    d.plannedStart = day(sp.ps);
    d.plannedFinish = day(pf);
    d.protoPlanned = day(pf + (d.category === "VALVE" ? 60 : 110));
  }
  const pace = (i: number) => (Array.isArray(sp.pace) ? sp.pace[i] : sp.pace ?? 1);
  const need = DESIGN.map((s, i) => (ok.includes(s) ? Math.max(1, dur[i] * pace(i)) : 0));
  const truth: Record<Stage, number> = { CALC: 0, D3: 0, D2: 0, REVIEW: 0, MFG: 0, PM: 0, RFQ: 0, PROTO: 0 };
  const stageStart: Partial<Record<Stage, number>> = {};
  const cur = () => ok.find((s) => truth[s] < 1 - EPS) ?? null;
  const startDay = sp.ps != null ? sp.ps + (sp.lag ?? 0) : null;
  const blockOn = (k: number) => sp.blocks?.find((b) => k >= b.s && (b.d === 0 || k < b.s + b.d));
  const round5 = (v: number) => (v >= 1 - EPS ? 1 : Math.floor(v * 20) / 20);
  let doneDay: number | null = null;
  let lastUpdateAt: number | null = null;

  const update = (k: number) => {
    const t = at(k, 14 + (d.id % 4));
    let changed = false;
    for (const s of ok) {
      const v = round5(truth[s]);
      if (fmtPct(v) !== fmtPct(d.pct[s])) {
        ev(d, "PROGRESS", owner, t, t, { stage: s, from: fmtPct(d.pct[s]), to: fmtPct(v) });
        d.pct[s] = v;
        changed = true;
      }
    }
    if (!d.actualStart && startDay != null && progressOf(d.pct) > 0) {
      d.actualStart = day(startDay);
      ev(d, "STARTED", owner, t, t0(d.actualStart), { to: d.actualStart });
    }
    if (completed(d.pct) && !d.actualFinish) {
      d.actualFinish = day(k);
      ev(d, "RELEASED", owner, t, t, { to: d.actualFinish });
    } else if (!d.actualFinish && !sp.keepForecast) {
      // Move the forecast when the remaining work no longer fits, with the reason behind the delay.
      const remaining = ok.reduce((a, s) => a + (1 - truth[s]) * need[DESIGN.indexOf(s)], 0);
      const projected = k + Math.ceil(remaining) + 2;
      const base = d.forecastFinish ?? d.plannedFinish;
      if (base && projected > offset(base) + 2) {
        const recent = sp.blocks?.filter((b) => b.s <= k && b.s >= k - 35).pop();
        const slow = need.reduce((a, n) => a + n, 0) > dur.reduce((a, n, i) => a + (ok.includes(DESIGN[i]) ? n : 0), 0) * 1.08;
        const reason: DelayReason = recent ? recent.r : slow ? "UNDERESTIMATED" : "OTHER_WORK";
        const to = day(projected + 1);
        ev(d, "FORECAST", owner, t, t, { from: base, to, reason, note: recent ? null : slow ? "More detail work than planned" : null });
        d.forecastFinish = to;
        changed = true;
      }
    }
    if (!changed) ev(d, "NOTE", owner, t, t, { field: "checked", note: "Checked: no change this week." });
    d.lastUpdate = t;
    lastUpdateAt = t;
  };

  const first = Math.min(startDay ?? 0, IMPORT_DAY, sp.added ?? 0);
  for (let k = first; k <= -1; k++) {
    // the day's work
    if (startDay != null && k >= startDay && doneDay == null && !blockOn(k)) {
      let left = 1;
      while (left > EPS) {
        const s = cur();
        if (!s) break;
        if (stageStart[s] == null) stageStart[s] = k;
        const n = need[DESIGN.indexOf(s)];
        const room = (1 - truth[s]) * n;
        if (left >= room) { truth[s] = 1; left -= room; } else { truth[s] += left / n; left = 0; }
      }
      if (!cur()) doneDay = k;
    }
    // the import: the tracker as it stood, its stage start dates as history
    if (k === IMPORT_DAY && sp.added == null) {
      ev(d, "IMPORTED", LEAD.id, IMPORT_AT, IMPORT_AT, { note: `Imported from ${FILE}` });
      if (startDay != null && startDay <= k) {
        d.actualStart = day(startDay);
        ev(d, "STARTED", LEAD.id, IMPORT_AT, t0(d.actualStart), { to: d.actualStart, note: "From the tracker" });
      }
      for (const s of ok) d.pct[s] = round5(truth[s]);
      let prev: Stage | null = null;
      for (const s of ok) {
        if (prev && d.pct[prev] === 1 && stageStart[s] != null && stageStart[s]! <= k) {
          ev(d, "PROGRESS", LEAD.id, IMPORT_AT, t0(day(stageStart[s]!)), { stage: prev, to: "1", note: `${LABEL[s]} started on this day (from the tracker)` });
        }
        prev = s;
      }
      for (const s of ok) if ((d.pct[s] ?? 0) > 0) ev(d, "IMPORTED", LEAD.id, IMPORT_AT, IMPORT_AT, { stage: s, to: fmtPct(d.pct[s]) });
      if (doneDay != null) {
        d.actualFinish = day(doneDay);
        ev(d, "RELEASED", LEAD.id, IMPORT_AT, t0(d.actualFinish), { to: d.actualFinish, note: "From the tracker" });
      }
      if (sp.trackerSlip && d.plannedFinish) {
        d.forecastFinish = day(pf + sp.trackerSlip);
        ev(d, "FORECAST", LEAD.id, IMPORT_AT, IMPORT_AT, { from: d.plannedFinish, to: d.forecastFinish, note: "From the tracker, no reason given" });
      }
      d.lastUpdate = t0(AS_OF);
    }
    if (k === sp.added) {
      const t = at(k, 11);
      ev(d, "CREATED", LEAD.id, t, t, { note: "Added in the app" });
      d.lastUpdate = t;
    }
    const known = sp.added != null ? k >= sp.added : k > IMPORT_DAY;
    if (!known) continue;
    // blocks, recorded on the day they start and end
    for (const b of sp.blocks ?? []) {
      if (b.s === k && !d.actualFinish) {
        const t = at(k, 10);
        ev(d, "BLOCKED", owner, t + 2 * HOUR, t, { reason: b.r, note: b.n });
        Object.assign(d, { blockReason: b.r, blockSince: t, blockNote: b.n, lastUpdate: t + 2 * HOUR });
        if (b.d === 0) notify(LEAD.id, `${d.code} ${d.model} is blocked`, `${reasonInfo(b.r).label}: ${b.n}`, `/designs?open=${d.id}`, (-k) * DAY);
      }
      if (b.d > 0 && b.s + b.d === k && d.blockReason === b.r) {
        const t = at(k, 9);
        ev(d, "UNBLOCKED", owner, t, t, { reason: b.r });
        Object.assign(d, { blockReason: null, blockSince: null, blockNote: null, lastUpdate: t });
      }
    }
    // the weekly update
    // Not started yet: the engineer still checks it weekly ("no change"), so it does not go stale.
    const anchor = startDay != null && startDay <= -1 ? startDay - 1 : IMPORT_DAY + 3;
    const weekly = k >= anchor && (k - anchor) % 7 === 0 && !d.actualFinish && k <= (sp.stop ?? 0);
    if (weekly) update(k);
  }
  if (lastUpdateAt != null && sp.next) ev(d, "NOTE", owner, lastUpdateAt, lastUpdateAt, { field: "next_action", note: sp.next });
  d.nextAction = sp.next ?? null;
  d.comment = sp.comment ?? null;
  // after the release: PM approval, foundry RFQ, prototype
  if (d.actualFinish) {
    const since = -offset(d.actualFinish);
    d.pct.PM = since > 20 ? 1 : 0.5;
    d.pct.RFQ = since > 70 ? 1 : since > 30 ? 0.5 : 0;
    d.pct.PROTO = since > 120 ? 0.4 : 0;
  }
}
SPECS.forEach(build);

// ------------------------------------------------------------------ requests

export function handle(method: string, url: string, body: unknown, params?: Record<string, unknown>): unknown {
  const u = new URL(url, "http://demo.local");
  const q: Record<string, string> = Object.fromEntries(u.searchParams);
  for (const [k, v] of Object.entries(params ?? {})) if (v != null) q[k] = String(v);
  const p = u.pathname;
  const id = Number(p.split("/")[3]);
  const b = (body ?? {}) as Record<string, unknown>;
  if (p === "/api/auth/login") { setDemoUser(LEAD.id); return currentAuth(); }
  if (p === "/api/auth/logout") { loggedOut = true; return {}; }
  if (p === "/api/auth/refresh") return currentAuth();
  if (loggedOut) throw new DemoError(401, "Log in to continue.");
  if (method === "GET" && p === "/api/designs") return list();
  if (method === "GET" && p === "/api/designs/analysis") return analyse(q.from, (q.category as Category) || null);
  if (p === "/api/designs/export.xlsx") throw new DemoError(400, "Export is turned off in this demo. In the app, this downloads the tracker as an Excel workbook.");
  if (p.startsWith("/api/designs/import")) throw new DemoError(400, "Importing is turned off in this demo. In the app, a lead uploads the design follow-up workbook here.");
  if (method === "POST" && p === "/api/designs") return create(b);
  if (method === "GET" && /^\/api\/designs\/\d+$/.test(p)) return detail(id);
  if (method === "POST" && p.endsWith("/update")) return update(id, b as UpdateBody);
  if (method === "POST" && p.endsWith("/block")) return block(id, b as { reason?: DelayReason; note?: string; since?: string });
  if (method === "POST" && p.endsWith("/unblock")) return unblock(id);
  if (method === "PUT" && p.endsWith("/plan")) return plan(id, b as PlanBody);
  if (method === "GET" && p === "/api/notifications") {
    const items = (inbox.get(me.id) ?? []).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    return { unread: items.filter((n) => !n.read).length, items } satisfies Inbox;
  }
  if (p === "/api/notifications/read-all") { (inbox.get(me.id) ?? []).forEach((n) => (n.read = true)); return {}; }
  if (p.startsWith("/api/notifications/")) { (inbox.get(me.id) ?? []).forEach((n) => { if (n.id === id) n.read = true; }); return {}; }
  if (p.startsWith("/api/board")) return board();
  throw new DemoError(404, "This part of the app is not in the demo.");
}

export const demoSummary = () => {
  const now = nowMs();
  return rows.map((d) => {
    const s = state(d, now);
    return { code: d.code, health: s.r.health, progress: Math.round(s.r.progress * 100), planned: s.r.plannedPct == null ? null : Math.round(s.r.plannedPct * 100), late: s.r.daysLate, stage: s.r.stage, block: d.blockReason, slip: s.r.finishSlip, stale: view(s, now).stale };
  });
};
export { analyse as demoAnalyse };
