package com.phova.licenseload.report;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.phova.licenseload.analytics.AnalyticsService;
import com.phova.licenseload.analytics.AnalyticsService.WaitGroup;
import com.phova.licenseload.analytics.LoadCalculator.LicenseLoad;
import com.phova.licenseload.analytics.LoadCalculator.State;
import com.phova.licenseload.analytics.LoadCalculator.WeekCell;
import com.phova.licenseload.board.BoardDtos.EventView;
import com.phova.licenseload.board.BoardService;
import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.importer.IngestClient;

/** Gathers planned load, recorded waits and the board log for a period, and has the ingest service write the workbook. */
@Service
public class ReportService {
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZoneId.of("Africa/Casablanca"));

    private final AnalyticsService analytics;
    private final BoardService board;
    private final IngestClient ingest;
    private final Clock clock;

    public ReportService(AnalyticsService analytics, BoardService board, IngestClient ingest, Clock clock) {
        this.analytics = analytics;
        this.board = board;
        this.ingest = ingest;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public byte[] capacityReport(LocalDate from, LocalDate to, String licenseCode) {
        if (from != null && to != null && to.isBefore(from)) throw ApiException.badRequest("The end date is before the start date.");
        var load = analytics.load(from, to);
        List<LicenseLoad> lics = load.load().licenses().stream()
                .filter(l -> licenseCode == null || licenseCode.isBlank() || l.code().equals(licenseCode)).toList();
        List<LocalDate> weeks = load.load().weeks();
        LocalDate periodFrom = from != null ? from : weeks.isEmpty() ? null : weeks.get(0);
        LocalDate periodTo = to != null ? to : weeks.isEmpty() ? null : weeks.get(weeks.size() - 1).plusDays(6);

        List<Map<String, Object>> licenseRows = new ArrayList<>();
        List<Map<String, Object>> overRows = new ArrayList<>();
        int totalOver = 0;
        List<String> overNames = new ArrayList<>();
        for (LicenseLoad l : lics) {
            List<Map<String, Object>> weekly = new ArrayList<>();
            for (WeekCell c : l.cells()) {
                weekly.add(map("week", c.week().toString(), "days", c.days(), "capacity", l.capacityDays(), "count", c.count()));
                if (c.state() == State.OVER || c.state() == State.OVERLAP) {
                    overRows.add(map("week", c.week().toString(), "license", l.name(),
                            "finding", c.state() == State.OVER ? "Overbooked" : "More studies than seats",
                            "days", c.days(), "capacity", l.capacityDays(),
                            "studies", c.studies().stream().map(s -> s.ref() + " " + nz(s.pump()) + (s.engineer() == null ? "" : ", " + s.engineer()))
                                    .collect(Collectors.joining("; "))));
                }
            }
            long noEffort = l.unknownEffort();
            licenseRows.add(map("name", l.name(), "seats", l.seats() == null ? "Not set" : l.seats(),
                    "calendar", l.always() ? "24/7" : "Office hours", "studies", l.studyCount(), "weeksInUse", l.cells().size(),
                    "overWeeks", l.overWeeks().size(), "overlapWeeks", l.overlapWeeks().size(), "noEffort", noEffort, "weekly", weekly));
            totalOver += l.overWeeks().size();
            if (!l.overWeeks().isEmpty()) overNames.add(l.name() + " (" + l.overWeeks().size() + ")");
        }
        overRows.sort((a, b) -> ((String) a.get("week")).compareTo((String) b.get("week")));

        var waits = analytics.waits(periodFrom, periodTo);
        Instant evFrom = periodFrom == null ? clock.instant().minus(Duration.ofDays(30)) : periodFrom.atStartOfDay().toInstant(ZoneOffset.UTC);
        Instant evTo = periodTo == null ? clock.instant() : periodTo.plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        List<EventView> events = board.events(evFrom, evTo, 5000);

        String period = periodFrom == null ? "no planned weeks" : periodFrom + " to " + periodTo;
        String lead = totalOver > 0
                ? "From " + period + ", planned work needed more license time than the seats can give in " + totalOver
                  + " license-week(s): " + String.join(", ", overNames) + "."
                : "From " + period + ", planned work stayed within license capacity.";
        if (waits.count() > 0) {
            lead += " On the license board, " + hours(waits.totalSeconds()) + " hours were lost waiting for licenses across "
                    + waits.count() + " wait(s).";
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("title", "License capacity report");
        body.put("lead", lead);
        body.put("generatedAt", STAMP.format(clock.instant()));
        body.put("period", map("from", periodFrom == null ? "" : periodFrom.toString(), "to", periodTo == null ? "" : periodTo.toString()));
        var imp = load.importBatch();
        body.put("source", imp == null ? map("fileName", "No workbook imported yet")
                : map("fileName", imp.fileName() + ", sheet " + imp.sheetName(), "sha256", imp.sha256(),
                      "uploadedAt", STAMP.format(imp.uploadedAt())));
        body.put("basis", "Planned load comes from the workbook's dates and effort. Waits come from the license board.");
        body.put("licenses", licenseRows);
        body.put("overCapacity", overRows);
        body.put("waits", map("totalHours", hours(waits.totalSeconds()), "count", waits.count(),
                "byLicense", groups(waits.byLicense()), "byPump", groups(waits.byPump()), "byEngineer", groups(waits.byEngineer())));
        body.put("events", events.stream().map(e -> map("at", STAMP.format(e.at()), "engineer", e.user().displayName(),
                "event", describe(e), "license", e.license().name(), "pump", nz(e.pump()), "stage", nz(e.stage()))).toList());
        return ingest.capacityReport(body);
    }

    static String describe(EventView e) {
        String d = e.durationSeconds() == null ? "" : duration(e.durationSeconds());
        String by = e.actor() == null ? "" : " by " + e.actor().displayName();
        return switch (e.type()) {
            case TAKE -> "Took the license";
            case RELEASE -> "Released after " + d;
            case AUTO_RELEASE -> "Released automatically after " + d + ", no answer to the reminder";
            case RELEASE_BY_LEAD -> "Released" + by + " after " + d;
            case KEEP -> "Confirmed still in use";
            case WAIT -> "Joined the waiting line";
            case GOT -> "Got the license after waiting " + d;
            case LEAVE -> "Left the waiting line after " + d;
            case REMOVED_FROM_LINE -> "Removed from the waiting line" + by + " after " + d;
        };
    }

    static String duration(long seconds) {
        long m = Math.round(seconds / 60.0);
        long h = m / 60;
        long r = m % 60;
        return h > 0 ? h + " h" + (r > 0 ? " " + r + " min" : "") : r + " min";
    }

    private static double hours(long seconds) {
        return Math.round(seconds / 36.0) / 100.0;
    }

    private static List<Map<String, Object>> groups(List<WaitGroup> list) {
        return list.stream().map(g -> map("key", g.key(), "count", g.count(), "hours", hours(g.seconds()))).toList();
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }
}
