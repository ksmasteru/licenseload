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
