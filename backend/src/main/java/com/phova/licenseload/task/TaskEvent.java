package com.phova.licenseload.task;

import java.time.Instant;

import org.hibernate.annotations.Immutable;

import com.phova.licenseload.task.TaskEnums.BlockReason;
import com.phova.licenseload.task.TaskEnums.TaskAction;
import com.phova.licenseload.user.AppUser;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/** One status change on an assigned study. Append-only, enforced by a database trigger. */
@Entity
@Immutable
@Table(name = "task_event")
public class TaskEvent {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "task_key", nullable = false)
    private String taskKey;

    @Column(nullable = false)
    private String ref;

    private String pump;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private TaskAction action;

    @Enumerated(EnumType.STRING)
    private BlockReason reason;

    private String note;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private AppUser user;

    @Column(nullable = false)
    private Instant at;

    protected TaskEvent() {}

    public TaskEvent(String taskKey, String ref, String pump, TaskAction action, BlockReason reason, String note, AppUser user, Instant at) {
        this.taskKey = taskKey;
        this.ref = ref;
        this.pump = pump;
        this.action = action;
        this.reason = reason;
        this.note = note;
        this.user = user;
        this.at = at;
    }

    public Long getId() { return id; }
    public String getTaskKey() { return taskKey; }
    public TaskAction getAction() { return action; }
    public BlockReason getReason() { return reason; }
    public String getNote() { return note; }
    public AppUser getUser() { return user; }
    public Instant getAt() { return at; }
}
