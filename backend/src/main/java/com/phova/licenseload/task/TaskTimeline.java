package com.phova.licenseload.task;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import com.phova.licenseload.task.TaskEnums.BlockReason;
import com.phova.licenseload.task.TaskEnums.TaskAction;
import com.phova.licenseload.task.TaskEnums.TaskStatus;

/** Plain Java: plays a task's history forward to get its status and how long it was blocked. */
public final class TaskTimeline {
    private TaskTimeline() {}

    public record Step(Instant at, TaskAction action, BlockReason reason, String note) {}

    public record State(TaskStatus status, Instant since, BlockReason reason, String note, long blockedSeconds, int timesBlocked) {}

    /** Blocked time still counts up to now while the task is blocked. */
    public static State replay(List<Step> steps, Instant now) {
        TaskStatus status = TaskStatus.NOT_STARTED;
        Instant since = null;
        Instant blockedFrom = null;
        BlockReason reason = null;
        String note = null;
        long blocked = 0;
        int times = 0;
        for (Step e : steps) {
            if (blockedFrom != null && e.action() != TaskAction.BLOCK) {
                blocked += Math.max(0, Duration.between(blockedFrom, e.at()).toSeconds());
                blockedFrom = null;
            }
            switch (e.action()) {
                case START, RESUME, REOPEN -> status = TaskStatus.IN_PROGRESS;
                case BLOCK -> {
                    status = TaskStatus.BLOCKED;
                    if (blockedFrom == null) blockedFrom = e.at();
                    times++;
                }
                case DONE -> status = TaskStatus.DONE;
            }
            reason = status == TaskStatus.BLOCKED ? e.reason() : null;
            note = status == TaskStatus.BLOCKED ? e.note() : null;
            since = e.at();
        }
        if (blockedFrom != null) blocked += Math.max(0, Duration.between(blockedFrom, now).toSeconds());
        return new State(status, since, reason, note, blocked, times);
    }
}
