package com.phova.licenseload.analytics;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.phova.licenseload.analytics.LoadCalculator.Capacity;
import com.phova.licenseload.analytics.LoadCalculator.PlannedStudy;
import com.phova.licenseload.analytics.LoadCalculator.Result;
import com.phova.licenseload.board.WaitEntry;
import com.phova.licenseload.board.WaitRepository;
import com.phova.licenseload.importer.ImportDtos.ImportView;
import com.phova.licenseload.importer.ImportService;
import com.phova.licenseload.importer.Study;
import com.phova.licenseload.license.License;
import com.phova.licenseload.license.LicenseCalendar;
import com.phova.licenseload.license.LicenseRepository;

/** Planned load from the current workbook, and time actually lost waiting on the license board. */
@Service
public class AnalyticsService {
    private final ImportService imports;
    private final LicenseRepository licenses;
    private final WaitRepository waits;
    private final Clock clock;

    public AnalyticsService(ImportService imports, LicenseRepository licenses, WaitRepository waits, Clock clock) {
        this.imports = imports;
        this.licenses = licenses;
        this.waits = waits;
        this.clock = clock;
    }

    public record LoadView(ImportView importBatch, Result load, int studiesWithoutLicense, int studiesWithoutDates) {}

    @Transactional(readOnly = true)
    public LoadView load(LocalDate from, LocalDate to) {
        List<Study> studies = imports.currentStudies();
        List<PlannedStudy> planned = studies.stream().map(AnalyticsService::planned).toList();
        List<Capacity> caps = licenses.findAllByOrderByCodeAsc().stream()
                .filter(l -> l.isActive() && (!l.isDiscovered() || planned.stream().anyMatch(p -> p.licenses().contains(l.getCode()))))
                .map(AnalyticsService::capacity).toList();
        int noLicense = (int) studies.stream().filter(s -> s.getLicenses().isEmpty()).count();
        int noDates = (int) studies.stream().filter(s -> s.getStartDate() == null).count();
        return new LoadView(imports.currentImport(), LoadCalculator.calculate(planned, caps, from, to), noLicense, noDates);
    }

    public record WaitGroup(String key, int count, long seconds, int open) {}

    public record WaitSummary(Instant from, Instant to, long totalSeconds, int count, List<WaitGroup> byLicense,
                              List<WaitGroup> byPump, List<WaitGroup> byEngineer) {}

    /** Waits that started in the period. A wait still open counts up to now. */
    @Transactional(readOnly = true)
    public WaitSummary waits(LocalDate from, LocalDate to) {
        Instant now = clock.instant();
        Instant end = to == null ? now.plus(Duration.ofMinutes(1)) : to.plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        Instant start = from == null ? end.minus(Duration.ofDays(90)) : from.atStartOfDay().toInstant(ZoneOffset.UTC);
        List<WaitEntry> list = waits.findStartedBetween(start, end);
        long total = list.stream().mapToLong(w -> seconds(w, now)).sum();
        return new WaitSummary(start, end, total, list.size(),
                group(list, w -> w.getLicense().getName(), now),
                group(list, WaitEntry::getPump, now),
                group(list, w -> w.getUser().getDisplayName(), now));
    }

    private static List<WaitGroup> group(List<WaitEntry> list, Function<WaitEntry, String> key, Instant now) {
        Map<String, long[]> acc = new LinkedHashMap<>();
        for (WaitEntry w : list) {
            long[] a = acc.computeIfAbsent(key.apply(w), k -> new long[3]);
            a[0]++;
            a[1] += seconds(w, now);
            if (w.getEndedAt() == null) a[2]++;
        }
        return acc.entrySet().stream()
                .map(e -> new WaitGroup(e.getKey(), (int) e.getValue()[0], e.getValue()[1], (int) e.getValue()[2]))
                .sorted(Comparator.comparingLong(WaitGroup::seconds).reversed())
                .toList();
    }

    private static long seconds(WaitEntry w, Instant now) {
        Instant end = w.getEndedAt() == null ? now : w.getEndedAt();
        return Math.max(0, Duration.between(w.getSince(), end).toSeconds());
    }

    static PlannedStudy planned(Study s) {
        return new PlannedStudy(s.getRef(), s.getPump(), s.getLabel(), s.getEngineer(), s.getLicenses(), s.getStartDate(),
                s.getFinishDate(), s.getEffortDays() == null ? null : s.getEffortDays().doubleValue(), s.getStatus());
    }

    static Capacity capacity(License l) {
        return new Capacity(l.getCode(), l.getName(), l.getSeats(), l.getCalendar() == LicenseCalendar.ALWAYS);
    }
}
