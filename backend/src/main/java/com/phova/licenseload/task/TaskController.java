package com.phova.licenseload.task;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.phova.licenseload.security.AuthUser;
import com.phova.licenseload.task.TaskDtos.TaskActionRequest;
import com.phova.licenseload.task.TaskDtos.TaskView;
import com.phova.licenseload.task.TaskDtos.TasksView;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/tasks")
public class TaskController {
    private final TaskService tasks;

    public TaskController(TaskService tasks) {
        this.tasks = tasks;
    }

    /** Studies the current workbook assigns to the logged-in person. */
    @GetMapping("/mine")
    public TasksView mine() {
        return tasks.mine(AuthUser.current());
    }

    /** Every assignment in the current workbook with its status, for leads. */
    @GetMapping
    @PreAuthorize("hasAnyRole('LEAD','ADMIN')")
    public TasksView all() {
        return tasks.all();
    }

    /** Started, blocked (with a reason), resumed, done or reopened. */
    @PostMapping("/events")
    public TaskView act(@Valid @RequestBody TaskActionRequest body) {
        return tasks.act(body, AuthUser.current());
    }
}
