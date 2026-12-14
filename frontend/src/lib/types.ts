export type Role = "ENGINEER" | "LEAD" | "ADMIN";
export type Calendar = "OFFICE" | "ALWAYS";

export interface User { id: number; username: string; displayName: string; role: Role; active: boolean; planningName: string | null }
export interface UserRef { id: number; displayName: string }
export interface AuthResponse { accessToken: string; expiresIn: number; user: User }

export interface License {
  id: number; code: string; name: string; seats: number | null; calendar: Calendar; reminderHours: number;
  autoReleaseHours: number; maxRunHours: number | null; active: boolean; discovered: boolean;
}
export interface LicenseRef { id: number; code: string; name: string }

export interface SessionView {
  id: number; user: UserRef; pump: string; stage: string; startedAt: string; confirmedAt: string;
  reminderAt: string | null; autoReleaseAt: string | null; runLimitAt: string | null;
}
export interface WaitView { id: number; user: UserRef; pump: string; stage: string; since: string }
export interface LicenseBoard { license: License; seats: number; free: number; sessions: SessionView[]; queue: WaitView[]; watcherIds: number[] }
export interface BoardView { serverTime: string; licenses: LicenseBoard[] }

export type EventType = "TAKE" | "RELEASE" | "AUTO_RELEASE" | "RELEASE_BY_LEAD" | "KEEP" | "WAIT" | "GOT" | "LEAVE" | "REMOVED_FROM_LINE";
export interface EventView {
  id: number; at: string; type: EventType; user: UserRef; license: LicenseRef; pump: string | null; stage: string | null;
  durationSeconds: number | null; actor: UserRef | null;
}

export interface ImportView {
  id: number; fileName: string; fileSize: number; sha256: string; sheetName: string; headerRow: number; rowCount: number;
  uploadedBy: UserRef; uploadedAt: string; mapping: Record<string, string>; extraHeaders: string[];
  issueCounts: Record<string, number>; active: boolean;
}
export interface Study {
  id: number; rowNumber: number; ref: string; pump: string | null; pumpId: string | null; label: string | null;
  description: string | null; category: string | null; priority: string | null; engineer: string | null;
  licenses: string[]; licenseText: string | null; start: string | null;
  finish: string | null; due: string | null; effortDays: number | null; effortRaw: string | null; status: string | null;
  issues: string[]; extras: Record<string, string>;
}
export interface StudiesView { importBatch: ImportView | null; studies: Study[] }

export type CellState = "OK" | "OVERLAP" | "OVER" | "UNKNOWN";
export interface StudyShare {
  ref: string; pump: string | null; label: string | null; engineer: string | null; firstWeek: string; lastWeek: string;
  daysThisWeek: number | null; status: string | null;
}
export interface WeekCell { week: string; count: number; days: number; unknown: number; state: CellState; studies: StudyShare[] }
export interface LicenseLoad {
  code: string; name: string; seats: number | null; always: boolean; capacityDays: number | null; cells: WeekCell[];
  overWeeks: string[]; overlapWeeks: string[]; studyCount: number; unknownEffort: number; maxDays: number;
}
export interface LoadView {
  importBatch: ImportView | null; load: { weeks: string[]; licenses: LicenseLoad[] };
  studiesWithoutLicense: number; studiesWithoutDates: number;
}

export interface WaitGroup { key: string; count: number; seconds: number; open: number }
export interface WaitSummary {
  from: string; to: string; totalSeconds: number; count: number; byLicense: WaitGroup[]; byPump: WaitGroup[]; byEngineer: WaitGroup[];
}

export interface Field { key: string; label: string; need: "required" | "license" | "team" | "recommended" | "optional" }
export interface SheetPreview {
  name: string; headerRow: number; headers: string[]; signature: string; rowCount: number; preview: string[][];
  mapping: Record<string, number>; score: number; savedMapping: boolean;
}
export interface ParseResult { sha256: string; fields: Field[]; sheets: SheetPreview[]; bestSheet: number }

export type ActivityKind = "USING" | "WAITING";
export interface Activity { kind: ActivityKind; license: LicenseRef; pump: string; stage: string; since: string; position: number | null }
export interface PlannedStudy { ref: string; pump: string | null; label: string | null; licenses: string[]; start: string | null; finish: string | null; status: string | null }
export interface Person { user: UserRef; role: Role; now: Activity[]; plannedThisWeek: PlannedStudy[] }
export interface PlannedOnly { name: string; plannedThisWeek: PlannedStudy[] }
export interface OverviewView { serverTime: string; week: string; planFile: string | null; people: Person[]; plannedWithoutAccount: PlannedOnly[] }

export interface NotificationItem { id: number; createdAt: string; kind: string; title: string; body: string | null; link: string | null; read: boolean }
export interface Inbox { unread: number; items: NotificationItem[] }

export type TaskStatus = "NOT_STARTED" | "IN_PROGRESS" | "BLOCKED" | "DONE";
export type TaskAction = "START" | "BLOCK" | "RESUME" | "DONE" | "REOPEN";
export type BlockReason = "LICENSE" | "INPUT_DATA" | "REVIEW" | "TEST_RESULTS" | "TECHNICAL" | "OTHER";
export interface TaskEventView { at: string; action: TaskAction; reason: BlockReason | null; note: string | null; by: UserRef }
export interface Task {
  key: string; ref: string; pump: string | null; label: string | null; category: string | null; engineer: string | null;
  licenses: string[]; licenseCodes: string[]; start: string | null; finish: string | null; due: string | null; workbookStatus: string | null;
  status: TaskStatus; statusSince: string | null; blockedReason: BlockReason | null; blockedNote: string | null;
  blockedSeconds: number; timesBlocked: number; history: TaskEventView[];
}
export interface TasksView { planFile: string | null; serverTime: string; tasks: Task[] }

export interface Reference { team: Record<string, string>; pumps: Record<string, string>; stages: string[]; hoursPerDay: number }

// ------------------------------------------------------------------ designs (design follow-up tracker)

export type Category = "VALVE" | "PUMP" | "OTHER";
export type Stage = "CALC" | "D3" | "D2" | "REVIEW" | "MFG" | "PM" | "RFQ" | "PROTO";
export type ReasonGroup = "REVIEWS" | "INPUTS" | "PLANNING" | "TOOLS" | "OTHER";
export type DelayReason =
  | "DESIGN_REVIEW" | "APPROVAL" | "INPUT_DATA" | "OTHER_TEAM" | "SUPPLIER" | "TEST_RESULTS" | "OTHER_WORK"
  | "UNDERESTIMATED" | "ABSENCE" | "ORGANISATION" | "ON_HOLD" | "LICENSE" | "REWORK" | "TECHNICAL" | "OTHER";
export type Health = "COMPLETED" | "ON_HOLD" | "NOT_PLANNED" | "UPCOMING" | "DELAYED" | "AT_RISK" | "ON_TRACK";
export type DesignEventType =
  | "IMPORTED" | "CREATED" | "PROGRESS" | "STARTED" | "RELEASED" | "REOPENED" | "BLOCKED" | "UNBLOCKED" | "FORECAST" | "PLAN" | "NOTE";

export interface StageInfo { key: Stage; label: string; design: boolean }
export interface ReasonInfo { key: DelayReason; label: string; group: ReasonGroup; groupLabel: string }
export interface DesignSettings {
  atRisk: number; delayed: number; slipToleranceDays: number; staleDays: number; weights: Partial<Record<Stage, number>>; updatedAt: string | null;
}
export interface DesignMeta { stages: StageInfo[]; reasons: ReasonInfo[]; settings: DesignSettings }

export interface Design {
  id: number; code: string; category: Category; family: string | null; model: string; series: string | null;
  lead: string | null; co: string | null; priority: string | null;
  plannedStart: string | null; plannedFinish: string | null; planStages: Partial<Record<Stage, string>>;
  actualStart: string | null; forecastFinish: string | null; actualFinish: string | null;
  protoPlanned: string | null; protoActual: string | null;
  /** Stage to 0..1; a stage that does not apply is absent. */
  pct: Partial<Record<Stage, number>>; progress: number; plannedPct: number | null; stage: Stage | null; health: Health;
  startSlipDays: number | null; finishSlipDays: number | null; daysLate: number;
  blockReason: DelayReason | null; blockSince: string | null; blockNote: string | null; blockedDays: number; timesBlocked: number;
  inStageSince: string | null; inStageKnown: boolean; lastProgress: string | null;
  nextAction: string | null; comment: string | null; lastUpdate: string | null; stale: boolean; canEdit: boolean;
}
export interface DesignImportInfo {
  id: number; fileName: string; sha256: string; uploadedAt: string; uploadedBy: UserRef; created: number; updated: number; issues: string[];
}
export interface DesignsView {
  serverTime: string; today: string; meta: DesignMeta; designs: Design[]; canManage: boolean; myNames: string[];
  lastImport: DesignImportInfo | null;
}
export interface DesignEvent {
  id: number; at: string; effective: string; type: DesignEventType; stage: Stage | null; field: string | null;
  from: string | null; to: string | null; reason: DelayReason | null; note: string | null; by: UserRef;
}
export interface DesignDetail { design: Design; history: DesignEvent[] }
export interface DesignImportPreview {
  sheet: string; designs: number; newCodes: string[]; existingCodes: string[]; issues: string[]; namesWithoutAccount: string[];
  firstImport: boolean; asOf: string | null;
}

export interface ReasonRow {
  reason: DelayReason; label: string; group: ReasonGroup; groupLabel: string; occurrences: number; days: number; avgDays: number;
  designs: number; openNow: number; slipCount: number; slipDays: number;
}
export interface StageRow {
  stage: Stage; label: string; open: number; overdue: number; daysOverdue: number; blockedNow: number;
  avgAgeDays: number | null; ageKnown: number; avgKnownDays: number | null; knownCount: number; avgPlannedDays: number | null;
}
export interface StuckRow {
  id: number; code: string; model: string; lead: string | null; stage: Stage | null; inStageDays: number; inStageKnown: boolean;
  daysLate: number; health: Health; blockReason: DelayReason | null; blockDays: number | null; daysSinceProgress: number | null;
}
export interface PersonRow {
  name: string; hasAccount: boolean; active: number; coActive: number; late: number; daysLate: number; released: number;
  releasedOnTime: number; avgSlip: number | null; blockedDays: number; topReason: DelayReason | null; daysSinceUpdate: number | null;
  stale: boolean;
}
export interface AnalysisTotals {
  designs: number; open: number; late: number; daysLate: number; blockedNow: number; stale: number; released: number;
  releasedOnTime: number; blockedDays: number; slipDays: number; slipDaysUnexplained: number; notExplained: number;
}
export interface Analysis {
  serverTime: string; from: string; to: string; category: Category | null; totals: AnalysisTotals; reasons: ReasonRow[];
  stages: StageRow[]; stuck: StuckRow[]; people: PersonRow[]; allPeople: boolean; trackedSince: string | null;
  settings: DesignSettings;
}
