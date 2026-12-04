package com.phova.licenseload.task;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import com.phova.licenseload.task.TaskEnums.BlockReason;
import com.phova.licenseload.task.TaskEnums.TaskAction;
import com.phova.licenseload.task.TaskEnums.TaskStatus;
import com.phova.licenseload.user.UserDtos.UserRef;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class TaskDtos {
    private TaskDtos() {}

    public record TaskEventView(Instant at, TaskAction action, BlockReason reason, String note, UserRef by) {}

    /**
     * An assigned study from the current workbook with its status. The plan fields come from the workbook;
     * status, blocked time and history come from what people recorded in the app.
     */
    public record TaskView(String key, String ref, String pump, String label, String category, String engineer,
                           List<String> licenses, List<String> licenseCodes, LocalDate start, LocalDate finish, LocalDate due, String workbookStatus,
                           TaskStatus status, Instant statusSince, BlockReason blockedReason, String blockedNote,
                           long blockedSeconds, int timesBlocked, List<TaskEventView> history) {}

    public record TasksView(String planFile, Instant serverTime, List<TaskView> tasks) {}

    public record TaskActionRequest(@NotBlank @Size(max = 300) String taskKey, @NotNull TaskAction action, BlockReason reason,
                                    @Size(max = 500) String note) {}
}
