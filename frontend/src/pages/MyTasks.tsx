import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "../lib/api";
import type { BlockReason, BoardView, LicenseBoard, Task, TaskAction, TasksView } from "../lib/types";
import { plural, todayISO } from "../lib/format";
import { weekOf } from "../lib/weeks";
import TaskCard from "../components/TaskCard";
import { Empty, ErrorNote, Loading, useToast } from "../components/ui";
import { ACTION_TEXT } from "../lib/tasks";

/** The studies the lead's workbook assigns to the logged-in engineer, with buttons to report progress. */
export default function MyTasksPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["tasks", "mine"], queryFn: async () => (await api.get<TasksView>("/api/tasks/mine")).data, refetchInterval: 30_000 });
  const [showDone, setShowDone] = useState(false);
  const [skew, setSkew] = useState(0);
  useEffect(() => { if (q.data) setSkew(Date.parse(q.data.serverTime) - Date.now()); }, [q.data]);

  const act = useMutation({
    mutationFn: async (v: { task: Task; action: TaskAction; reason?: BlockReason; note?: string }) =>
      (await api.post<Task>("/api/tasks/events", { taskKey: v.task.key, action: v.action, reason: v.reason, note: v.note })).data,
    onSuccess: async (t, v) => {
      toast(`${ACTION_TEXT[v.action]}: ${t.pump || t.ref}.${v.action === "BLOCK" ? " Your lead has been told." : ""}${v.action === "DONE" && t.licenseCodes.length ? " Licenses no other study of yours is using were released." : ""}`);
      await Promise.all([qc.invalidateQueries({ queryKey: ["tasks"] }), qc.invalidateQueries({ queryKey: ["board"] })]);
    },
    onError: (e) => toast(errorMessage(e)),
  });

  const board = useQuery({ queryKey: ["board"], queryFn: async () => (await api.get<BoardView>("/api/board")).data, refetchInterval: 10_000 });
  const licenses = useMemo(() => new Map((board.data?.licenses ?? []).map((l) => [l.license.code, l])), [board.data]);

  const boardAct = useMutation({
    mutationFn: async (v: { url: string; body?: unknown; done: string }) => (await api.post<BoardView>(v.url, v.body ?? {})).data,
    onSuccess: (data, v) => { qc.setQueryData(["board"], data); toast(v.done); },
    onError: (e) => toast(errorMessage(e)),
  });

  // Busy license: join every line the study needs, then record the study as blocked, so the wait and the block match.
  const waitAndBlock = useMutation({
    mutationFn: async (v: { task: Task; lines: LicenseBoard[]; work: { pump: string; stage: string }; block: boolean }) => {
      for (const l of v.lines) qc.setQueryData(["board"], (await api.post<BoardView>(`/api/board/licenses/${l.license.id}/wait`, v.work)).data);
      if (v.block) {
        await api.post<Task>("/api/tasks/events", {
          taskKey: v.task.key, action: "BLOCK", reason: "LICENSE", note: `In line for ${v.lines.map((l) => l.license.name).join(", ")}`,
        });
      }
      return v;
    },
    onSuccess: async (v) => {
      toast(`You are in line for ${v.lines.map((l) => l.license.name).join(", ")}. You get it automatically when it is released.${v.block ? " The study is marked blocked and your lead has been told." : ""}`);
      await qc.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: async (e) => { toast(errorMessage(e)); await qc.invalidateQueries(); },
  });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorNote message={errorMessage(q.error)} />;
  if (!q.data.planFile) return <Empty title="No plan yet">Your assignments appear here once a lead uploads the planning workbook.</Empty>;

  const tasks = q.data.tasks;
  const now = Date.now() + skew;
  const thisWeek = weekOf(todayISO());
  const by = (s: Task["status"]) => tasks.filter((t) => t.status === s);
  const blocked = by("BLOCKED");
  const doing = by("IN_PROGRESS");
  const todo = by("NOT_STARTED");
  const done = by("DONE");
  const late = todo.filter((t) => t.start && weekOf(t.start) < thisWeek);

  if (!tasks.length) {
    return (
      <Empty title="Nothing is assigned to you in the current plan">
        Assignments come from the engineer column of {q.data.planFile}. If your name is written differently there, ask a lead to set
        “Name in the planning workbook” for you under Settings.
      </Empty>
    );
  }

  const section = (title: string, list: Task[], note?: string) =>
    list.length > 0 && (
      <section className="mt-7">
        <h2 className="heading text-xl">{title} <span className="text-muted font-normal text-base">{list.length}</span></h2>
        {note && <p className="text-muted text-[13.5px] mt-0.5">{note}</p>}
        <div className="grid gap-3 mt-2.5 [grid-template-columns:repeat(auto-fit,minmax(min(380px,100%),1fr))]">
          {list.map((t) => (
            <TaskCard
              key={t.key} task={t} now={now} licenses={licenses}
              busy={act.isPending || boardAct.isPending || waitAndBlock.isPending}
              onAct={(action, reason, note) => act.mutate({ task: t, action, reason, note })}
              onBoard={(url, done, body) => boardAct.mutate({ url, body, done })}
              onWait={(lines, work, block) => waitAndBlock.mutate({ task: t, lines, work, block })}
            />
          ))}
        </div>
      </section>
    );

  return (
    <>
      <h1 className={`finding ${blocked.length ? "text-alert" : ""}`} style={{ fontSize: "clamp(24px,3.4vw,34px)" }}>
        {blocked.length ? `${plural(blocked.length, "study", "studies")} blocked.` : doing.length ? `${plural(doing.length, "study", "studies")} in progress.` : `${plural(todo.length, "study", "studies")} to start.`}
      </h1>
      <p className="text-muted mt-1.5 max-w-[72ch]">
        Assigned to you in {q.data.planFile}: {doing.length} in progress, {blocked.length} blocked, {todo.length} to do, {done.length} done.
        Take the license a study needs, then press Start. If the license is busy, join the line: the study is marked blocked and
        the license comes to you automatically when it is released. Marking a study done releases its licenses.
      </p>
      {section("Blocked", blocked)}
      {section("In progress", doing)}
      {section("To do", todo, late.length ? `${plural(late.length, "study", "studies")} should already have started according to the plan.` : undefined)}
      {done.length > 0 && (
        <section className="mt-7">
          <button type="button" className="btn btn-quiet px-0" aria-expanded={showDone} onClick={() => setShowDone((s) => !s)}>
            {showDone ? "Hide" : "Show"} {plural(done.length, "finished study", "finished studies")}
          </button>
          {showDone && section("Done", done)}
        </section>
      )}
    </>
  );
}
