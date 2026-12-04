package com.phova.licenseload.overview;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.phova.licenseload.analytics.LoadCalculator;
import com.phova.licenseload.board.LicenseSession;
import com.phova.licenseload.board.SessionRepository;
import com.phova.licenseload.board.WaitEntry;
import com.phova.licenseload.board.WaitRepository;
import com.phova.licenseload.common.Names;
import com.phova.licenseload.importer.ImportDtos.ImportView;
import com.phova.licenseload.importer.ImportService;
import com.phova.licenseload.importer.Study;
import com.phova.licenseload.license.License;
import com.phova.licenseload.license.LicenseDtos.LicenseRef;
import com.phova.licenseload.license.LicenseRepository;
import com.phova.licenseload.overview.OverviewDtos.Activity;
import com.phova.licenseload.overview.OverviewDtos.Kind;
import com.phova.licenseload.overview.OverviewDtos.OverviewView;
import com.phova.licenseload.overview.OverviewDtos.Person;
import com.phova.licenseload.overview.OverviewDtos.PlannedOnly;
import com.phova.licenseload.overview.OverviewDtos.PlannedStudy;
import com.phova.licenseload.user.AppUser;
import com.phova.licenseload.user.Role;
import com.phova.licenseload.user.UserDtos.UserRef;
import com.phova.licenseload.user.UserRepository;

/**
 * Who is working on what right now: each person's seats and places in line from the board, next to the
 * studies the current workbook plans for them this week.
 */
@Service
public class OverviewService {
    static final ZoneId ZONE = ZoneId.of("Africa/Casablanca");

    private final UserRepository users;
    private final SessionRepository sessions;
    private final WaitRepository waits;
    private final LicenseRepository licenses;
    private final ImportService imports;
    private final Clock clock;

    public OverviewService(UserRepository users, SessionRepository sessions, WaitRepository waits, LicenseRepository licenses,
                           ImportService imports, Clock clock) {
        this.users = users;
        this.sessions = sessions;
        this.waits = waits;
        this.licenses = licenses;
        this.imports = imports;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public OverviewView overview() {
        Instant now = clock.instant();
        LocalDate week = LoadCalculator.weekOf(LocalDate.ofInstant(now, ZONE));
        Map<String, String> licenseNames = licenses.findAll().stream().collect(Collectors.toMap(License::getCode, License::getName));

        Map<Long, List<Activity>> activity = new HashMap<>();
        for (LicenseSession s : sessions.findOpen()) {
            activity.computeIfAbsent(s.getUser().getId(), k -> new ArrayList<>())
                    .add(new Activity(Kind.USING, LicenseRef.of(s.getLicense()), s.getPump(), s.getStage(), s.getStartedAt(), null));
        }
        Map<Long, Integer> place = new HashMap<>();
        for (WaitEntry w : waits.findOpen()) { // ordered by license line: since, then id
            int position = place.merge(w.getLicense().getId(), 1, Integer::sum);
            activity.computeIfAbsent(w.getUser().getId(), k -> new ArrayList<>())
                    .add(new Activity(Kind.WAITING, LicenseRef.of(w.getLicense()), w.getPump(), w.getStage(), w.getSince(), position));
        }

        Map<String, List<PlannedStudy>> planned = new LinkedHashMap<>();
        Map<String, String> plannedNames = new HashMap<>();
        for (Study s : imports.currentStudies()) {
            if (s.getEngineer() == null || s.getEngineer().isBlank() || !occupies(s, week)) continue;
            String key = key(s.getEngineer());
            plannedNames.putIfAbsent(key, s.getEngineer());
            planned.computeIfAbsent(key, k -> new ArrayList<>()).add(new PlannedStudy(s.getRef(), s.getPump(), s.getLabel(),
                    s.getLicenses().stream().map(c -> licenseNames.getOrDefault(c, c)).toList(), s.getStartDate(), s.getFinishDate(),
                    s.getStatus()));
        }

        List<Person> people = new ArrayList<>();
        for (AppUser u : users.findAllByOrderByDisplayNameAsc()) {
            List<Activity> nowList = activity.getOrDefault(u.getId(), List.of());
            List<PlannedStudy> plan = planned.remove(key(u.planningNameOrDisplayName()));
            if (plan == null) plan = List.of();
            boolean engineer = u.getRole() != Role.ADMIN;
            if (!u.isActive() || (!engineer && nowList.isEmpty() && plan.isEmpty())) continue;
            people.add(new Person(UserRef.of(u), u.getRole(), nowList, plan));
        }
        people.sort(Comparator.comparingInt(OverviewService::rank).thenComparing(p -> p.user().displayName()));

        List<PlannedOnly> orphans = planned.entrySet().stream()
                .map(e -> new PlannedOnly(plannedNames.get(e.getKey()), e.getValue()))
                .sorted(Comparator.comparing(PlannedOnly::name))
                .toList();
        ImportView current = imports.currentImport();
        return new OverviewView(now, week, current == null ? null : current.fileName(), people, orphans);
    }

    /** Using a license first, then waiting, then planned work only, then nothing. */
    private static int rank(Person p) {
        if (p.now().stream().anyMatch(a -> a.kind() == Kind.USING)) return 0;
        if (!p.now().isEmpty()) return 1;
        return p.plannedThisWeek().isEmpty() ? 3 : 2;
    }

    private static boolean occupies(Study s, LocalDate week) {
        if (s.getStartDate() == null) return false;
        LocalDate end = s.getFinishDate() == null || s.getFinishDate().isBefore(s.getStartDate()) ? s.getStartDate() : s.getFinishDate();
        return !LoadCalculator.weekOf(s.getStartDate()).isAfter(week) && !LoadCalculator.weekOf(end).isBefore(week);
    }

    static String key(String name) {
        return Names.key(name);
    }
}
