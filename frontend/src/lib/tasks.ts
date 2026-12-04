import type { BlockReason, TaskAction, TaskStatus } from "./types";

export const REASONS: Record<BlockReason, string> = {
  LICENSE: "Waiting for a license",
  INPUT_DATA: "Waiting for input data",
  REVIEW: "Waiting for a review or approval",
  TEST_RESULTS: "Waiting for test results",
  TECHNICAL: "Technical problem",
  OTHER: "Other",
};

export const STATUS: Record<TaskStatus, { label: string; cls: string }> = {
  NOT_STARTED: { label: "Not started", cls: "flag" },
  IN_PROGRESS: { label: "In progress", cls: "flag bg-flow-soft text-flow" },
  BLOCKED: { label: "Blocked", cls: "flag flag-meh" },
  DONE: { label: "Done", cls: "flag text-ok" },
};

export const ACTION_TEXT: Record<TaskAction, string> = {
  START: "Started",
  BLOCK: "Blocked",
  RESUME: "Resumed",
  DONE: "Marked done",
  REOPEN: "Reopened",
};
