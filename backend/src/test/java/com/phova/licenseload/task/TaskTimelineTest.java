package com.phova.licenseload.task;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.phova.licenseload.task.TaskEnums.BlockReason;
import com.phova.licenseload.task.TaskEnums.TaskAction;
import com.phova.licenseload.task.TaskEnums.TaskStatus;
import com.phova.licenseload.task.TaskTimeline.Step;

class TaskTimelineTest {
    private static final Instant T0 = Instant.parse("2026-11-09T08:00:00Z");

    private static Step at(int minutes, TaskAction action, BlockReason reason) {
        return new Step(T0.plusSeconds(minutes * 60L), action, reason, null);
    }

    @Test
    void notStartedWithoutHistory() {
        assertEquals(TaskStatus.NOT_STARTED, TaskTimeline.replay(List.of(), T0).status());
    }

    @Test
    void addsUpBlockedTimeIncludingAnOpenBlock() {
        var r = TaskTimeline.replay(List.of(
                at(0, TaskAction.START, null),
                at(60, TaskAction.BLOCK, BlockReason.LICENSE),
                at(150, TaskAction.RESUME, null),
                at(200, TaskAction.BLOCK, BlockReason.INPUT_DATA)), T0.plusSeconds(260 * 60L));
        assertEquals(TaskStatus.BLOCKED, r.status());
        assertEquals(BlockReason.INPUT_DATA, r.reason());
        assertEquals((90 + 60) * 60L, r.blockedSeconds());
        assertEquals(2, r.timesBlocked());
    }

    @Test
    void doneEndsABlock() {
        var r = TaskTimeline.replay(List.of(at(0, TaskAction.BLOCK, BlockReason.REVIEW), at(30, TaskAction.DONE, null)), T0.plusSeconds(3600));
        assertEquals(TaskStatus.DONE, r.status());
        assertEquals(30 * 60L, r.blockedSeconds());
    }
}
