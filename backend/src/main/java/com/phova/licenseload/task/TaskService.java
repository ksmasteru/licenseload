package com.phova.licenseload.task;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.phova.licenseload.board.BoardService;
import com.phova.licenseload.board.SessionRepository;
import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.common.Names;
import com.phova.licenseload.importer.ImportDtos.ImportView;
import com.phova.licenseload.importer.ImportService;
import com.phova.licenseload.importer.Study;
import com.phova.licenseload.license.License;
import com.phova.licenseload.license.LicenseRepository;
import com.phova.licenseload.notification.NotificationService;
import com.phova.licenseload.security.AuthUser;
import com.phova.licenseload.task.TaskDtos.TaskActionRequest;
import com.phova.licenseload.task.TaskDtos.TaskEventView;
import com.phova.licenseload.task.TaskDtos.TaskView;
import com.phova.licenseload.task.TaskDtos.TasksView;
import com.phova.licenseload.task.TaskEnums.BlockReason;
import com.phova.licenseload.task.TaskEnums.TaskAction;
import com.phova.licenseload.task.TaskEnums.TaskStatus;
import com.phova.licenseload.user.AppUser;
import com.phova.licenseload.user.Role;
import com.phova.licenseload.user.UserDtos.UserRef;
import com.phova.licenseload.user.UserRepository;

/**
 * Assignments come from the lead's workbook: a study belongs to the person whose name is in its engineer column.
 * Engineers record progress here (started, blocked with a reason, resumed, done). Status history survives new
 * uploads because tasks are keyed by their study ID in the workbook.
 */
@Service
public class TaskService {
    private final ImportService imports;
    private final TaskEventRepository events;
    private final UserRepository users;
    private final LicenseRepository licenses;
    private final NotificationService notifications;
    private final SessionRepository sessions;
    private final BoardService board;
    private final Clock clock;

    public TaskService(ImportService imports, TaskEventRepository events, UserRepository users, LicenseRepository licenses,
                       NotificationService notifications, SessionRepository sessions, BoardService board, Clock clock) {
        this.imports = imports;
        this.events = events;
        this.users = users;
        this.licenses = licenses;
        this.notifications = notifications;
        this.sessions = sessions;
        this.board = board;
        this.clock = clock;
    }

    /** Licenses on the board that the study needs, in workbook order. Licenses taken off the board are not required. */
    private List<License> requiredLicenses(Study s) {
        return s.getLicenses().stream().map(licenses::findByCode).flatMap(java.util.Optional::stream)
                .filter(License::isActive).toList();
    }

    /** Stable across uploads when the workbook has a study ID column; otherwise pump, start date and name. */
    static String taskKey(Study s) {
        String ref = s.getRef();
        if (ref != null && !ref.startsWith("Row ")) return "id:" + Names.key(ref);
        return "row:" + Names.key(s.getPump()) + "|" + s.getStartDate() + "|" + Names.key(s.getLabel());
    }

    @Transactional(readOnly = true)
    public TasksView mine(AuthUser who) {
        AppUser me = activeUser(who);
        String name = Names.key(me.planningNameOrDisplayName());
        List<Study> studies = imports.currentStudies().stream().filter(s -> Names.key(s.getEngineer()).equals(name)).toList();
        return view(studies);
    }

    @Transactional(readOnly = true)
    public TasksView all() {
        return view(imports.currentStudies());
    }

    @Transactional
    public TaskView act(TaskActionRequest req, AuthUser who) {
        AppUser actor = activeUser(who);
        Study study = imports.currentStudies().stream().filter(s -> taskKey(s).equals(req.taskKey())).findFirst()
                .orElseThrow(() -> ApiException.notFound("Task in the current plan"));
        boolean assigned = Names.key(study.getEngineer()).equals(Names.key(actor.planningNameOrDisplayName()));
        if (!assigned && !who.isLeadOrAdmin()) throw ApiException.forbidden("This study is assigned to someone else.");

        List<TaskEvent> history = events.findForKeys(Set.of(req.taskKey()));
        TaskStatus status = replay(history, clock.instant()).status();
        TaskAction action = req.action();
        boolean allowed = switch (status) {
            case NOT_STARTED -> action == TaskAction.START || action == TaskAction.BLOCK || action == TaskAction.DONE;
            case IN_PROGRESS -> action == TaskAction.BLOCK || action == TaskAction.DONE;
            case BLOCKED -> action == TaskAction.RESUME || action == TaskAction.DONE;
            case DONE -> action == TaskAction.REOPEN;
        };
        if (!allowed) throw ApiException.conflict("This study is " + status.name().toLowerCase().replace('_', ' ') + ", so that step is not possible.");
        String note = req.note() == null || req.note().isBlank() ? null : req.note().trim();
        if (action == TaskAction.BLOCK && req.reason() == null) throw ApiException.badRequest("Choose why the study is blocked.");
        if (action == TaskAction.BLOCK && req.reason() == BlockReason.OTHER && note == null) {
            throw ApiException.badRequest("Describe what is blocking the study.");
        }
        if (assigned && (action == TaskAction.START || action == TaskAction.RESUME)) {
            List<String> missing = requiredLicenses(study).stream()
                    .filter(l -> !sessions.existsByLicense_IdAndUser_IdAndEndedAtIsNull(l.getId(), actor.getId()))
                    .map(License::getName).toList();
            if (!missing.isEmpty()) {
                throw ApiException.conflict("Take " + String.join(" and ", missing)
                        + " before you start. If it is busy, join the line and mark the study blocked.");
            }
        }

        Instant now = clock.instant();
        events.save(new TaskEvent(req.taskKey(), study.getRef(), study.getPump(), action,
                action == TaskAction.BLOCK ? req.reason() : null, note, actor, now));

        if (action == TaskAction.BLOCK) {
            String what = study.getPump() == null ? study.getRef() : study.getPump();
            String body = req.reason().label() + (note == null ? "" : ": " + note);
            for (AppUser lead : users.findAllByOrderByDisplayNameAsc()) {
                if (lead.isActive() && lead.getRole() == Role.LEAD && !lead.getId().equals(actor.getId())) {
                    notifications.notify(lead, "TASK_BLOCKED", actor.getDisplayName() + " is blocked on " + what, body, "/assignments");
                }
            }
        }
        if (action == TaskAction.DONE && assigned) releaseUnneeded(study, actor, who);
        return view(List.of(study)).tasks().get(0);
    }

    /** Frees the study's licenses, unless another of the person's studies in progress still needs one. */
    private void releaseUnneeded(Study done, AppUser actor, AuthUser who) {
        String me = Names.key(actor.planningNameOrDisplayName());
        List<Study> others = imports.currentStudies().stream()
                .filter(s -> !taskKey(s).equals(taskKey(done)) && Names.key(s.getEngineer()).equals(me)).toList();
        Map<String, List<TaskEvent>> byKey = others.isEmpty() ? Map.of()
                : events.findForKeys(others.stream().map(TaskService::taskKey).collect(Collectors.toSet())).stream()
                        .collect(Collectors.groupingBy(TaskEvent::getTaskKey));
        Instant now = clock.instant();
        Set<String> stillNeeded = others.stream()
                .filter(s -> replay(byKey.getOrDefault(taskKey(s), List.of()), now).status() == TaskStatus.IN_PROGRESS)
                .flatMap(s -> s.getLicenses().stream()).collect(Collectors.toSet());
        for (License l : requiredLicenses(done)) {
            if (stillNeeded.contains(l.getCode())) continue;
            sessions.findFirstByLicense_IdAndUser_IdAndEndedAtIsNull(l.getId(), actor.getId())
                    .ifPresent(s -> board.release(s.getId(), who));
        }
    }

    // ------------------------------------------------------------------ building views

    private TasksView view(List<Study> studies) {
        Map<String, String> licenseNames = licenses.findAll().stream().collect(Collectors.toMap(License::getCode, License::getName));
        Map<String, List<TaskEvent>> byKey = studies.isEmpty() ? Map.of()
                : events.findForKeys(studies.stream().map(TaskService::taskKey).collect(Collectors.toSet())).stream()
                        .collect(Collectors.groupingBy(TaskEvent::getTaskKey));
        Instant now = clock.instant();
        List<TaskView> list = new ArrayList<>();
        for (Study s : studies) {
            String key = taskKey(s);
            List<TaskEvent> history = byKey.getOrDefault(key, List.of());
            TaskTimeline.State r = replay(history, now);
            list.add(new TaskView(key, s.getRef(), s.getPump(), s.getLabel(), s.getCategory(), s.getEngineer(),
                    s.getLicenses().stream().map(c -> licenseNames.getOrDefault(c, c)).toList(), s.getLicenses(),
                    s.getStartDate(), s.getFinishDate(), s.getDueDate(), s.getStatus(), r.status(), r.since(), r.reason(), r.note(),
                    r.blockedSeconds(), r.timesBlocked(),
                    history.stream().map(e -> new TaskEventView(e.getAt(), e.getAction(), e.getReason(), e.getNote(), UserRef.of(e.getUser()))).toList()));
        }
        list.sort(Comparator.comparing(TaskView::start, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(TaskView::ref, Comparator.nullsLast(Comparator.naturalOrder())));
        ImportView current = imports.currentImport();
        return new TasksView(current == null ? null : current.fileName(), now, list);
    }

    static TaskTimeline.State replay(List<TaskEvent> history, Instant now) {
        return TaskTimeline.replay(history.stream()
                .map(e -> new TaskTimeline.Step(e.getAt(), e.getAction(), e.getReason(), e.getNote())).toList(), now);
    }

    private AppUser activeUser(AuthUser who) {
        return users.findById(who.id()).filter(AppUser::isActive).orElseThrow(() -> ApiException.forbidden("Your account is not active."));
    }
}
