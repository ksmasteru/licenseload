package com.phova.licenseload.board;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.phova.licenseload.board.BoardDtos.BoardView;
import com.phova.licenseload.board.BoardDtos.EventView;
import com.phova.licenseload.board.BoardDtos.LicenseBoard;
import com.phova.licenseload.board.BoardDtos.SessionView;
import com.phova.licenseload.board.BoardDtos.WaitView;
import com.phova.licenseload.board.BoardDtos.WorkRequest;
import com.phova.licenseload.board.BoardEnums.EndReason;
import com.phova.licenseload.board.BoardEnums.EventType;
import com.phova.licenseload.board.BoardEnums.WaitOutcome;
import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.license.License;
import com.phova.licenseload.license.LicenseCalendar;
import com.phova.licenseload.license.LicenseDtos.LicenseRef;
import com.phova.licenseload.license.LicenseDtos.LicenseView;
import com.phova.licenseload.license.LicenseRepository;
import com.phova.licenseload.notification.NotificationService;
import com.phova.licenseload.security.AuthUser;
import com.phova.licenseload.user.AppUser;
import com.phova.licenseload.user.UserDtos.UserRef;
import com.phova.licenseload.user.UserRepository;

/**
 * The license board: take a seat, release it, or wait in line. Every change locks the license row first,
 * so two people can never get the same last seat, and every change writes a board event.
 */
@Service
public class BoardService {
    private static final Logger log = LoggerFactory.getLogger(BoardService.class);

    private final LicenseRepository licenses;
    private final SessionRepository sessions;
    private final WaitRepository waits;
    private final EventRepository events;
    private final UserRepository users;
    private final LicenseWatchRepository watches;
    private final NotificationService notifications;
    private final Clock clock;

    public BoardService(LicenseRepository licenses, SessionRepository sessions, WaitRepository waits, EventRepository events,
                        UserRepository users, LicenseWatchRepository watches, NotificationService notifications, Clock clock) {
        this.licenses = licenses;
        this.sessions = sessions;
        this.waits = waits;
        this.events = events;
        this.users = users;
        this.watches = watches;
        this.notifications = notifications;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ reading

    @Transactional(readOnly = true)
    public BoardView board() {
        Map<Long, List<LicenseSession>> open = sessions.findOpen().stream()
                .collect(Collectors.groupingBy(s -> s.getLicense().getId()));
        Map<Long, List<WaitEntry>> lines = waits.findOpen().stream()
                .collect(Collectors.groupingBy(w -> w.getLicense().getId()));
        Map<Long, List<Long>> watchers = watches.pairs().stream()
                .collect(Collectors.groupingBy(WatchPair::licenseId, Collectors.mapping(WatchPair::userId, Collectors.toList())));
        List<LicenseBoard> boards = new ArrayList<>();
        for (License lic : licenses.findByActiveTrueOrderByCodeAsc()) {
            List<SessionView> held = open.getOrDefault(lic.getId(), List.of()).stream().map(s -> sessionView(lic, s)).toList();
            List<WaitView> queue = lines.getOrDefault(lic.getId(), List.of()).stream()
                    .map(w -> new WaitView(w.getId(), UserRef.of(w.getUser()), w.getPump(), w.getStage(), w.getSince())).toList();
            int seats = lic.seatsOrOne();
            boards.add(new LicenseBoard(LicenseView.of(lic), seats, Math.max(0, seats - held.size()), held, queue,
                    watchers.getOrDefault(lic.getId(), List.of())));
        }
        return new BoardView(clock.instant(), boards);
    }

    @Transactional(readOnly = true)
    public List<EventView> events(Instant from, Instant to, int limit) {
        return events.findBetween(from, to, PageRequest.of(0, Math.min(Math.max(limit, 1), 5000))).stream()
                .map(e -> new EventView(e.getId(), e.getAt(), e.getType(), UserRef.of(e.getUser()), LicenseRef.of(e.getLicense()),
                        e.getPump(), e.getStage(), e.getDurationSeconds(), e.getActor() == null ? null : UserRef.of(e.getActor())))
                .toList();
    }

    private SessionView sessionView(License lic, LicenseSession s) {
        boolean office = lic.getCalendar() == LicenseCalendar.OFFICE;
        Instant reminder = office ? s.getConfirmedAt().plus(Duration.ofHours(lic.getReminderHours())) : null;
        Instant autoRelease = office ? s.getConfirmedAt().plus(Duration.ofHours(lic.getAutoReleaseHours())) : null;
        Instant runLimit = lic.getMaxRunHours() == null ? null : s.getStartedAt().plus(Duration.ofHours(lic.getMaxRunHours()));
        return new SessionView(s.getId(), UserRef.of(s.getUser()), s.getPump(), s.getStage(), s.getStartedAt(), s.getConfirmedAt(),
                reminder, autoRelease, runLimit);
    }

    // ------------------------------------------------------------------ actions

    @Transactional
    public BoardView take(long licenseId, WorkRequest work, AuthUser who) {
        License lic = lockActive(licenseId);
        AppUser user = user(who);
        Instant now = clock.instant();
        if (sessions.existsByLicense_IdAndUser_IdAndEndedAtIsNull(lic.getId(), user.getId())) {
            throw ApiException.conflict("You already hold " + lic.getName() + ".");
        }
        if (sessions.countOpen(lic.getId()) >= lic.seatsOrOne()) {
            throw ApiException.conflict("No seat of " + lic.getName() + " is free. Join the waiting line instead.");
        }
        if (!waits.findOpenForLicense(lic.getId()).isEmpty()) {
            throw ApiException.conflict("Others are waiting for " + lic.getName() + ". Join the waiting line.");
        }
        sessions.save(new LicenseSession(lic, user, work.pump().trim(), work.stage().trim(), now));
        record(now, EventType.TAKE, user, lic, work.pump(), work.stage(), null, null);
        watches.findByLicense_IdAndUser_Id(lic.getId(), user.getId()).ifPresent(w -> watches.delete(w));
        return board();
    }

    @Transactional
    public BoardView joinLine(long licenseId, WorkRequest work, AuthUser who) {
        License lic = lockActive(licenseId);
        AppUser user = user(who);
        Instant now = clock.instant();
        if (sessions.existsByLicense_IdAndUser_IdAndEndedAtIsNull(lic.getId(), user.getId())) {
            throw ApiException.conflict("You already hold " + lic.getName() + ".");
        }
        if (waits.existsByLicense_IdAndUser_IdAndEndedAtIsNull(lic.getId(), user.getId())) {
            throw ApiException.conflict("You are already in line for " + lic.getName() + ".");
        }
        if (sessions.countOpen(lic.getId()) < lic.seatsOrOne() && waits.findOpenForLicense(lic.getId()).isEmpty()) {
            throw ApiException.conflict("A seat of " + lic.getName() + " is free. Take it instead.");
        }
        waits.save(new WaitEntry(lic, user, work.pump().trim(), work.stage().trim(), now));
        record(now, EventType.WAIT, user, lic, work.pump(), work.stage(), null, null);
        watches.findByLicense_IdAndUser_Id(lic.getId(), user.getId()).ifPresent(w -> watches.delete(w));
        return board();
    }

    @Transactional
    public BoardView release(long sessionId, AuthUser who) {
        LicenseSession s = sessions.findById(sessionId).orElseThrow(() -> ApiException.notFound("Session"));
        License lic = lock(s.getLicense().getId());
        if (s.getEndedAt() != null) throw ApiException.conflict("This seat was already released.");
        boolean own = s.getUser().getId() == who.id();
        if (!own && !who.isLeadOrAdmin()) throw ApiException.forbidden("Only the person holding the seat, or a lead, can release it.");
        Instant now = clock.instant();
        s.end(now, own ? EndReason.RELEASED : EndReason.RELEASED_BY_LEAD);
        record(now, own ? EventType.RELEASE : EventType.RELEASE_BY_LEAD, s.getUser(), lic, s.getPump(), s.getStage(),
                seconds(s.getStartedAt(), now), own ? null : user(who));
        handOver(lic, now);
        announceIfFree(lic);
        return board();
    }

    @Transactional
    public BoardView keep(long sessionId, AuthUser who) {
        LicenseSession s = sessions.findById(sessionId).orElseThrow(() -> ApiException.notFound("Session"));
        if (s.getEndedAt() != null) throw ApiException.conflict("This seat was already released.");
        if (s.getUser().getId() != who.id()) throw ApiException.forbidden("Only the person holding the seat can confirm it.");
        Instant now = clock.instant();
        s.confirm(now);
        record(now, EventType.KEEP, s.getUser(), s.getLicense(), s.getPump(), s.getStage(), null, null);
        return board();
    }

    @Transactional
    public BoardView leaveLine(long waitId, AuthUser who) {
        WaitEntry w = waits.findById(waitId).orElseThrow(() -> ApiException.notFound("Place in line"));
        License lic = lock(w.getLicense().getId());
        if (w.getEndedAt() != null) throw ApiException.conflict("This place in line has already ended.");
        boolean own = w.getUser().getId() == who.id();
        if (!own && !who.isLeadOrAdmin()) throw ApiException.forbidden("Only the person waiting, or a lead, can remove them from the line.");
        Instant now = clock.instant();
        w.end(now, own ? WaitOutcome.LEFT : WaitOutcome.REMOVED);
        record(now, own ? EventType.LEAVE : EventType.REMOVED_FROM_LINE, w.getUser(), lic, w.getPump(), w.getStage(),
                seconds(w.getSince(), now), own ? null : user(who));
        return board();
    }

    /**
     * Releases seats whose holder did not answer the reminder. The release is dated at the moment it became due,
     * not when the job ran, so the record stays exact.
     */
    @Transactional
    public int autoRelease() {
        Instant now = clock.instant();
        int released = 0;
        for (LicenseSession s : sessions.findOpen()) {
            License lic = s.getLicense();
            if (lic.getCalendar() != LicenseCalendar.OFFICE) continue;
            Instant due = s.getConfirmedAt().plus(Duration.ofHours(lic.getAutoReleaseHours()));
            if (due.isAfter(now)) continue;
            lock(lic.getId());
            s.end(due, EndReason.AUTO_RELEASED);
            record(due, EventType.AUTO_RELEASE, s.getUser(), lic, s.getPump(), s.getStage(), seconds(s.getStartedAt(), due), null);
            notifications.notify(s.getUser(), "AUTO_RELEASED", lic.getName() + " was released automatically",
                    "Nobody answered the reminder, so the seat was freed for others. Take it again from My tasks if you still need it.", "/tasks");
            handOver(lic, due);
            announceIfFree(lic);
            released++;
        }
        if (released > 0) log.info("Released {} seat(s) after unanswered reminders", released);
        return released;
    }

    /** Called after a lead adds seats, so people already waiting get them straight away. */
    @Transactional
    public void fillFreeSeats(long licenseId) {
        License lic = lock(licenseId);
        if (lic.isActive()) {
            handOver(lic, clock.instant());
            announceIfFree(lic);
        }
    }

    /** "Tell me when it is free": only possible while every seat is taken or people are waiting. */
    @Transactional
    public BoardView watch(long licenseId, AuthUser who) {
        License lic = lockActive(licenseId);
        AppUser user = user(who);
        if (sessions.existsByLicense_IdAndUser_IdAndEndedAtIsNull(lic.getId(), user.getId())) {
            throw ApiException.conflict("You already hold " + lic.getName() + ".");
        }
        if (sessions.countOpen(lic.getId()) < lic.seatsOrOne() && waits.findOpenForLicense(lic.getId()).isEmpty()) {
            throw ApiException.conflict(lic.getName() + " is free now. Take it.");
        }
        if (watches.findByLicense_IdAndUser_Id(lic.getId(), user.getId()).isEmpty()) {
            watches.save(new LicenseWatch(lic, user, clock.instant()));
        }
        return board();
    }

    @Transactional
    public BoardView unwatch(long licenseId, AuthUser who) {
        watches.findByLicense_IdAndUser_Id(licenseId, who.id()).ifPresent(w -> watches.delete(w));
        return board();
    }

    /** Sends the "still in use?" reminder once per confirmation, when it falls due. */
    @Transactional
    public int sendReminders() {
        Instant now = clock.instant();
        int sent = 0;
        for (LicenseSession s : sessions.findOpen()) {
            License lic = s.getLicense();
            if (lic.getCalendar() != LicenseCalendar.OFFICE || s.getRemindedAt() != null) continue;
            if (s.getConfirmedAt().plus(Duration.ofHours(lic.getReminderHours())).isAfter(now)) continue;
            Instant releaseAt = s.getConfirmedAt().plus(Duration.ofHours(lic.getAutoReleaseHours()));
            long minutes = Math.max(0, Duration.between(now, releaseAt).toMinutes());
            notifications.notify(s.getUser(), "STILL_IN_USE", "Still using " + lic.getName() + "?",
                    "Answer in My tasks, or the seat is released automatically in " + minutes + " min.", "/tasks");
            s.reminded(now);
            sent++;
        }
        return sent;
    }

    /** When a seat is free and nobody is in line, tells everyone who asked, then forgets their request. */
    private void announceIfFree(License lic) {
        if (sessions.countOpen(lic.getId()) >= lic.seatsOrOne() || !waits.findOpenForLicense(lic.getId()).isEmpty()) return;
        List<LicenseWatch> list = watches.findForLicense(lic.getId());
        for (LicenseWatch w : list) {
            notifications.notify(w.getUser(), "LICENSE_FREE", lic.getName() + " is free",
                    "A seat was just released. Take it from My tasks before someone else does.", "/tasks");
        }
        watches.deleteAll(list);
    }

    /** Gives free seats to the people first in line. Their wait ends and is recorded with its length. */
    private void handOver(License lic, Instant at) {
        List<WaitEntry> line = waits.findOpenForLicense(lic.getId());
        long held = sessions.countOpen(lic.getId());
        for (WaitEntry w : line) {
            if (held >= lic.seatsOrOne()) break;
            w.end(at, WaitOutcome.GOT_LICENSE);
            sessions.save(new LicenseSession(lic, w.getUser(), w.getPump(), w.getStage(), at));
            record(at, EventType.GOT, w.getUser(), lic, w.getPump(), w.getStage(), seconds(w.getSince(), at), null);
            notifications.notify(w.getUser(), "LICENSE_YOURS", lic.getName() + " is yours",
                    "Your turn came after " + Math.max(1, seconds(w.getSince(), at) / 60) + " min of waiting. Release it when you finish.", "/tasks");
            held++;
        }
    }

    private void record(Instant at, EventType type, AppUser user, License lic, String pump, String stage, Long duration, AppUser actor) {
        events.save(new BoardEvent(at, type, user, lic, pump == null ? null : pump.trim(), stage == null ? null : stage.trim(), duration, actor));
    }

    private License lockActive(long id) {
        License lic = lock(id);
        if (!lic.isActive()) throw ApiException.conflict(lic.getName() + " is not in use on the board.");
        return lic;
    }

    private License lock(long id) {
        return licenses.findByIdForUpdate(id).orElseThrow(() -> ApiException.notFound("License"));
    }

    private AppUser user(AuthUser who) {
        return users.findById(who.id()).filter(AppUser::isActive).orElseThrow(() -> ApiException.forbidden("Your account is not active."));
    }

    private static long seconds(Instant from, Instant to) {
        return Math.max(0, Duration.between(from, to).toSeconds());
    }
}
