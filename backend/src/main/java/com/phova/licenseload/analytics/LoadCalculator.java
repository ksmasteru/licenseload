package com.phova.licenseload.analytics;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Planned weekly load per license. Plain Java with no framework, so the rules are easy to test and read.
 *
 * Rules: weeks start on Monday. A study takes up every week from the week of its start date to the week of
 * its finish date. Its effort is spread evenly over those weeks. A seat gives 5 working days a week on office
 * hours, or 7 on a 24/7 calendar. A week is "over" when planned days exceed what the seats give, and "overlap"
 * when more studies than seats share the week but the days still fit.
 */
public final class LoadCalculator {
    private LoadCalculator() {}

    public record PlannedStudy(String ref, String pump, String label, String engineer, List<String> licenses,
                               LocalDate start, LocalDate finish, Double effortDays, String status) {}

    public record Capacity(String code, String name, Integer seats, boolean always) {}

    public enum State { OK, OVERLAP, OVER, UNKNOWN }

    public record StudyShare(String ref, String pump, String label, String engineer, LocalDate firstWeek, LocalDate lastWeek,
                             Double daysThisWeek, String status) {}

    public record WeekCell(LocalDate week, int count, double days, int unknown, State state, List<StudyShare> studies) {}

    public record LicenseLoad(String code, String name, Integer seats, boolean always, Double capacityDays, List<WeekCell> cells,
                              List<LocalDate> overWeeks, List<LocalDate> overlapWeeks, int studyCount, int unknownEffort,
                              double maxDays) {}

    public record Result(List<LocalDate> weeks, List<LicenseLoad> licenses) {}

    public static LocalDate weekOf(LocalDate d) {
        return d.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }

    public static List<LocalDate> weeksBetween(LocalDate a, LocalDate b) {
        List<LocalDate> out = new ArrayList<>();
        LocalDate w = weekOf(a);
        LocalDate end = weekOf(b);
        while (!w.isAfter(end) && out.size() < 520) {
            out.add(w);
            w = w.plusWeeks(1);
        }
        return out;
    }

    /** Weeks a study occupies, or an empty list if it has no start date. */
    public static List<LocalDate> weeksOf(PlannedStudy s) {
        if (s.start() == null) return List.of();
        LocalDate end = s.finish() == null || s.finish().isBefore(s.start()) ? s.start() : s.finish();
        return weeksBetween(s.start(), end);
    }

    /**
     * @param from first week to include, or null for the plan's first week
     * @param to   last week to include, or null for the plan's last week
     */
    public static Result calculate(List<PlannedStudy> studies, List<Capacity> licenses, LocalDate from, LocalDate to) {
        Map<PlannedStudy, List<LocalDate>> placed = new LinkedHashMap<>();
        for (PlannedStudy s : studies) {
            List<LocalDate> w = weeksOf(s);
            if (!w.isEmpty()) placed.put(s, w);
        }
        LocalDate first = placed.values().stream().map(l -> l.get(0)).min(Comparator.naturalOrder()).orElse(null);
        LocalDate last = placed.values().stream().map(l -> l.get(l.size() - 1)).max(Comparator.naturalOrder()).orElse(null);
        if (from != null) first = weekOf(from);
        if (to != null) last = weekOf(to);
        List<LocalDate> weeks = first == null || last == null || last.isBefore(first) ? List.of() : weeksBetween(first, last);
        LocalDate lo = weeks.isEmpty() ? null : weeks.get(0);
        LocalDate hi = weeks.isEmpty() ? null : weeks.get(weeks.size() - 1);

        List<LicenseLoad> result = new ArrayList<>();
        for (Capacity lic : licenses) {
            Integer seats = lic.seats() != null && lic.seats() > 0 ? lic.seats() : null;
            Double capacity = seats == null ? null : seats * (lic.always() ? 7.0 : 5.0);
            Map<LocalDate, MutableCell> cells = new TreeMap<>();
            int studyCount = 0;
            int unknownEffort = 0;
            for (Map.Entry<PlannedStudy, List<LocalDate>> e : placed.entrySet()) {
                PlannedStudy s = e.getKey();
                if (s.licenses() == null || !s.licenses().contains(lic.code())) continue;
                List<LocalDate> sw = e.getValue();
                Double perWeek = s.effortDays() == null ? null : s.effortDays() / sw.size();
                boolean inRange = false;
                for (LocalDate w : sw) {
                    if (lo == null || w.isBefore(lo) || w.isAfter(hi)) continue;
                    inRange = true;
                    MutableCell c = cells.computeIfAbsent(w, MutableCell::new);
                    c.count++;
                    if (perWeek == null) c.unknown++; else c.days += perWeek;
                    c.studies.add(new StudyShare(s.ref(), s.pump(), s.label(), s.engineer(), sw.get(0), sw.get(sw.size() - 1),
                            perWeek, s.status()));
                }
                if (inRange) {
                    studyCount++;
                    if (s.effortDays() == null) unknownEffort++;
                }
            }
            List<WeekCell> list = new ArrayList<>();
            List<LocalDate> over = new ArrayList<>();
            List<LocalDate> overlap = new ArrayList<>();
            double maxDays = 0;
            for (MutableCell c : cells.values()) {
                State state;
                if (capacity == null) state = State.UNKNOWN;
                else if (c.days > capacity + 1e-9) state = State.OVER;
                else if (c.count > seats) state = State.OVERLAP;
                else state = State.OK;
                if (state == State.OVER) over.add(c.week);
                if (state == State.OVERLAP) overlap.add(c.week);
                maxDays = Math.max(maxDays, c.days);
                list.add(new WeekCell(c.week, c.count, round(c.days), c.unknown, state, List.copyOf(c.studies)));
            }
            result.add(new LicenseLoad(lic.code(), lic.name(), seats, lic.always(), capacity, list, over, overlap, studyCount,
                    unknownEffort, round(maxDays)));
        }
        return new Result(weeks, result);
    }

    static double round(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    /** Whole weeks between two Mondays, used by callers that lay weeks out on a grid. */
    public static long weekIndex(LocalDate firstWeek, LocalDate week) {
        return ChronoUnit.WEEKS.between(firstWeek, week);
    }

    private static final class MutableCell {
        final LocalDate week;
        int count;
        double days;
        int unknown;
        final List<StudyShare> studies = new ArrayList<>();

        MutableCell(LocalDate week) { this.week = week; }
    }
}
