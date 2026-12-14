package com.phova.licenseload.design;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.phova.licenseload.board.WaitEntry;
import com.phova.licenseload.board.WaitRepository;
import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.common.Names;
import com.phova.licenseload.design.DesignDtos.Analysis;
import com.phova.licenseload.design.DesignDtos.PersonRow;
import com.phova.licenseload.design.DesignDtos.ReasonRow;
import com.phova.licenseload.design.DesignDtos.StageRow;
import com.phova.licenseload.design.DesignDtos.StuckRow;
import com.phova.licenseload.design.DesignDtos.Totals;
import com.phova.licenseload.design.DesignEnums.Category;
import com.phova.licenseload.design.DesignEnums.DelayReason;
import com.phova.licenseload.design.DesignEnums.Health;
import com.phova.licenseload.design.DesignEnums.Stage;
import com.phova.licenseload.design.DesignService.State;
import com.phova.licenseload.security.AuthUser;
import com.phova.licenseload.user.AppUser;
import com.phova.licenseload.user.UserRepository;

/**
 * Where design time goes, and why. Built only from the record:
 * <ul>
 *   <li>Time lost by cause: days designs were blocked, by the reason given, in the period. License waits on the board
 *       count for the design whose model or ID was given as the pump. Overlapping waits for one design count once.</li>
 *   <li>Days added to forecasts: each time a forecast finish moved later, and the reason given.</li>
 *   <li>Where open designs are: by current stage, how many are past their planned finish, and how long they have
 *       been in that stage.</li>
 *   <li>People: per engineer, for leads only. Engineers see their own row.</li>
 * </ul>
 * All days are calendar days, as in the tracker.
 */
@Service
public class DesignAnalysisService {
    private final DesignService designs;
    private final DesignRepository repo;
    private final DesignImportRepository imports;
    private final WaitRepository waits;
    private final UserRepository users;
    private final Clock clock;

    public DesignAnalysisService(DesignService designs, DesignRepository repo, DesignImportRepository imports, WaitRepository waits,
                                 UserRepository users, Clock clock) {
        this.designs = designs;
        this.repo = repo;
        this.imports = imports;
        this.waits = waits;
        this.users = users;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public Analysis analyse(LocalDate fromDay, LocalDate toDay, Category category, AuthUser who) {
        AppUser me = users.findById(who.id()).filter(AppUser::isActive)
                .orElseThrow(() -> ApiException.forbidden("Your account is not active."));
        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, ZoneOffset.UTC);
        DesignRules.Settings st = designs.rules();
        List<Design> list = repo.findByArchivedFalseOrderByCodeAsc().stream()
                .filter(d -> category == null || d.getCategory() == category).toList();
        List<State> states = designs.states(list, now);

        Set<Instant> importMoments = imports.findAll().stream().map(DesignImport::getUploadedAt).collect(Collectors.toSet());
        Instant firstEvent = states.stream().flatMap(s -> s.events().stream()).map(DesignEvent::getEffective).min(Comparator.naturalOrder()).orElse(now);
        Instant trackedSince = states.stream().flatMap(s -> s.events().stream()).filter(e -> !importMoments.contains(e.getAt()))
                .map(DesignEvent::getAt).min(Comparator.naturalOrder()).orElse(null);

        LocalDate to = toDay == null || toDay.isAfter(today) ? today : toDay;
        LocalDate from = fromDay != null ? fromDay : LocalDate.ofInstant(firstEvent, ZoneOffset.UTC);
        if (from.isAfter(to)) throw ApiException.badRequest("The start of the period is after its end.");
        Instant pFrom = from.atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant pTo = to.equals(today) ? now : to.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();

        Map<Long, List<Instant[]>> licenseWaits = licenseWaits(list, pFrom, pTo, now);
        List<ReasonRow> reasons = reasons(states, licenseWaits, pFrom, pTo);
        List<StageRow> stages = stages(states, now, today);
        List<StuckRow> stuck = stuck(states, now);
        boolean all = who.isLeadOrAdmin();
        Set<String> mine = designs.myKeys(me);
        List<PersonRow> people = people(states, st, licenseWaits, pFrom, pTo, now).stream()
                .filter(p -> all || mine.contains(Names.key(p.name()))).toList();

        int open = 0, late = 0, blockedNow = 0, stale = 0, released = 0, onTime = 0;
        long daysLate = 0;
        for (State s : states) {
            DesignRules.Result r = s.result();
            Design d = s.design();
            if (!r.completed()) {
                open++;
                if (d.getPlannedFinish() != null && today.isAfter(d.getPlannedFinish())) {
                    late++;
                    daysLate += ChronoUnit.DAYS.between(d.getPlannedFinish(), today);
                }
                if (d.getBlockReason() != null) blockedNow++;
                if (d.getLastUpdate() == null || Duration.between(d.getLastUpdate(), now).toDays() > st.staleDays()) stale++;
            } else if (d.getActualFinish() != null && !d.getActualFinish().isBefore(from) && !d.getActualFinish().isAfter(to)) {
                released++;
                if (r.daysLate() <= st.slipToleranceDays()) onTime++;
            }
        }
        double blockedDays = reasons.stream().mapToDouble(ReasonRow::days).sum();
        long slipDays = reasons.stream().mapToLong(ReasonRow::slipDays).sum();
        long unexplained = 0;
        int notExplained = 0;
        for (State s : states) {
            long u = s.history().slips().stream().filter(x -> x.reason() == null && inPeriod(x.at(), pFrom, pTo)).mapToLong(DesignHistory.Slip::days).sum();
            unexplained += u;
            boolean lateNoReason = !s.result().completed() && s.result().daysLate() > 0 && s.design().getBlockReason() == null
                    && s.history().slips().stream().noneMatch(x -> x.reason() != null)
                    && s.history().blocks().isEmpty();
            if (lateNoReason) notExplained++;
        }
        Totals totals = new Totals(states.size(), open, late, daysLate, blockedNow, stale, released, onTime, round(blockedDays),
                slipDays + unexplained, unexplained, notExplained);
        return new Analysis(now, from, to, category, totals, reasons, stages, stuck, people, all, trackedSince, designs.settingsView());
    }

    // ------------------------------------------------------------------ time lost by cause

    private List<ReasonRow> reasons(List<State> states, Map<Long, List<Instant[]>> licenseWaits, Instant from, Instant to) {
        Map<DelayReason, double[]> days = new EnumMap<>(DelayReason.class);   // [days]
        Map<DelayReason, int[]> counts = new EnumMap<>(DelayReason.class);    // [occurrences, designs, openNow, slipCount]
        Map<DelayReason, long[]> slips = new EnumMap<>(DelayReason.class);    // [slipDays]
        for (State s : states) {
            Map<DelayReason, List<Instant[]>> byReason = new EnumMap<>(DelayReason.class);
            for (DesignHistory.Block b : s.history().blocks()) {
                if (b.reason() == null || !b.to().isAfter(from) || !b.from().isBefore(to)) continue;
                byReason.computeIfAbsent(b.reason(), k -> new ArrayList<>()).add(new Instant[] {b.from(), b.to()});
                counts.computeIfAbsent(b.reason(), k -> new int[4])[0]++;
            }
            for (Instant[] w : licenseWaits.getOrDefault(s.design().getId(), List.of())) {
                byReason.computeIfAbsent(DelayReason.LICENSE, k -> new ArrayList<>()).add(w);
                counts.computeIfAbsent(DelayReason.LICENSE, k -> new int[4])[0]++;
            }
            for (Map.Entry<DelayReason, List<Instant[]>> e : byReason.entrySet()) {
                double d = DesignHistory.unionDays(e.getValue(), from, to);
                if (d <= 0) continue;
                days.computeIfAbsent(e.getKey(), k -> new double[1])[0] += d;
                counts.get(e.getKey())[1]++;
            }
            if (s.design().getBlockReason() != null && !s.result().completed()) counts.computeIfAbsent(s.design().getBlockReason(), k -> new int[4])[2]++;
            for (DesignHistory.Slip x : s.history().slips()) {
                if (x.reason() == null || !inPeriod(x.at(), from, to)) continue;
                counts.computeIfAbsent(x.reason(), k -> new int[4])[3]++;
                slips.computeIfAbsent(x.reason(), k -> new long[1])[0] += x.days();
            }
        }
        List<ReasonRow> out = new ArrayList<>();
        for (DelayReason r : DelayReason.values()) {
            int[] c = counts.getOrDefault(r, new int[4]);
            double d = days.getOrDefault(r, new double[1])[0];
            long sd = slips.getOrDefault(r, new long[1])[0];
            if (c[0] == 0 && c[2] == 0 && c[3] == 0 && d == 0) continue;
            out.add(new ReasonRow(r, r.label(), r.group(), r.group().label(), c[0], round(d), c[0] == 0 ? 0 : round(d / c[0]), c[1], c[2], c[3], sd));
        }
        out.sort(Comparator.comparingDouble(ReasonRow::days).reversed().thenComparing(Comparator.comparingLong(ReasonRow::slipDays).reversed()));
        return out;
    }

    /** License waits on the board, tied to a design when the pump given matches its model or ID. */
    private Map<Long, List<Instant[]>> licenseWaits(List<Design> list, Instant from, Instant to, Instant now) {
        Map<String, Long> byKey = new HashMap<>();
        for (Design d : list) {
            byKey.putIfAbsent(Names.key(d.getModel()), d.getId());
            byKey.putIfAbsent(Names.key(d.getCode()), d.getId());
        }
        Map<Long, List<Instant[]>> out = new HashMap<>();
        for (WaitEntry w : waits.findOverlapping(from, to)) {
            Long id = byKey.get(Names.key(w.getPump()));
            if (id == null) continue;
            out.computeIfAbsent(id, k -> new ArrayList<>()).add(new Instant[] {w.getSince(), w.getEndedAt() == null ? now : w.getEndedAt()});
        }
        return out;
    }

    // ------------------------------------------------------------------ where open designs are

    private List<StageRow> stages(List<State> states, Instant now, LocalDate today) {
        List<StageRow> out = new ArrayList<>();
        for (Stage stage : Stage.DESIGN) {
            int open = 0, overdue = 0, blocked = 0;
            long daysOverdue = 0;
            List<Double> ages = new ArrayList<>(), known = new ArrayList<>(), planned = new ArrayList<>();
            for (State s : states) {
                Design d = s.design();
                DesignRules.Result r = s.result();
                for (DesignHistory.Span sp : s.history().spans()) if (sp.stage() == stage && sp.known()) known.add(sp.days(now));
                Double p = plannedDays(d, stage);
                if (p != null) planned.add(p);
                if (r.completed() || r.stage() != stage || !started(s)) continue;
                open++;
                if (d.getBlockReason() != null) blocked++;
                if (d.getPlannedFinish() != null && today.isAfter(d.getPlannedFinish())) {
                    overdue++;
                    daysOverdue += ChronoUnit.DAYS.between(d.getPlannedFinish(), today);
                }
                DesignHistory.Span cur = s.history().currentSpan();
                if (cur != null && cur.stage() == stage && cur.fromKnown()) ages.add(cur.days(now));
            }
            out.add(new StageRow(stage, stage.label(), open, overdue, daysOverdue, blocked, avg(ages), ages.size(), avg(known),
                    known.size(), avg(planned)));
        }
        return out;
    }

    /** Planned days in a stage: from its planned start to the next stage's planned start (or the planned finish). */
    static Double plannedDays(Design d, Stage stage) {
        if (d.pct(stage) == null || d.planStart(stage) == null) return null;
        LocalDate start = d.planStart(stage);
        LocalDate end = null;
        boolean after = false;
        for (Stage s : Stage.DESIGN) {
            if (s == stage) { after = true; continue; }
            if (after && d.pct(s) != null && d.planStart(s) != null) { end = d.planStart(s); break; }
        }
        if (end == null) end = d.getPlannedFinish();
        if (end == null || end.isBefore(start)) return null;
        return (double) ChronoUnit.DAYS.between(start, end);
    }

    private static boolean started(State s) {
        return s.design().getActualStart() != null || s.result().progress() > 0;
    }

    private List<StuckRow> stuck(List<State> states, Instant now) {
        return states.stream()
                .filter(s -> !s.result().completed() && started(s) && (s.result().daysLate() > 0 || s.design().getBlockReason() != null))
                .sorted(Comparator.comparingInt((State s) -> s.result().daysLate()).reversed()
                        .thenComparing(s -> s.design().getCode()))
                .limit(15)
                .map(s -> {
                    Design d = s.design();
                    DesignHistory.Span cur = s.history().currentSpan();
                    boolean inStage = cur != null && cur.stage() == s.result().stage();
                    Double blockDays = d.getBlockSince() == null ? null : round(Duration.between(d.getBlockSince(), now).toSeconds() / 86400.0);
                    Instant lp = s.history().lastProgress();
                    return new StuckRow(d.getId(), d.getCode(), d.getModel(), d.getLeadName(), s.result().stage(),
                            inStage ? round(cur.days(now)) : 0, inStage && cur.fromKnown(), s.result().daysLate(), s.result().health(),
                            d.getBlockReason(), blockDays, lp == null ? null : round(Duration.between(lp, now).toSeconds() / 86400.0));
                }).toList();
    }

    // ------------------------------------------------------------------ people

    private List<PersonRow> people(List<State> states, DesignRules.Settings st, Map<Long, List<Instant[]>> licenseWaits,
                                   Instant from, Instant to, Instant now) {
        LocalDate today = LocalDate.ofInstant(now, ZoneOffset.UTC);
        Set<String> accounts = new HashSet<>();
        for (AppUser u : users.findAllByOrderByDisplayNameAsc()) {
            if (!u.isActive()) continue;
            accounts.add(Names.key(u.planningNameOrDisplayName()));
            accounts.add(Names.key(u.getDisplayName()));
        }
        Map<String, String> names = new LinkedHashMap<>();
        for (State s : states) {
            for (String n : new String[] {s.design().getLeadName(), s.design().getCoName()}) {
                if (n != null) names.putIfAbsent(Names.key(n), n);
            }
        }
        List<PersonRow> out = new ArrayList<>();
        for (Map.Entry<String, String> e : names.entrySet()) {
            String key = e.getKey();
            int active = 0, coActive = 0, late = 0, released = 0, onTime = 0;
            long daysLate = 0;
            double blocked = 0;
            List<Integer> finishSlips = new ArrayList<>();
            Map<DelayReason, Double> byReason = new EnumMap<>(DelayReason.class);
            Integer sinceUpdate = null;
            for (State s : states) {
                Design d = s.design();
                DesignRules.Result r = s.result();
                boolean lead = d.getLeadName() != null && Names.key(d.getLeadName()).equals(key);
                boolean co = d.getCoName() != null && Names.key(d.getCoName()).equals(key);
                if (!lead && !co) continue;
                if (!r.completed() && r.health() != Health.UPCOMING) {
                    if (lead) active++; else coActive++;
                    if (d.getLastUpdate() != null) {
                        int days = (int) Duration.between(d.getLastUpdate(), now).toDays();
                        sinceUpdate = sinceUpdate == null ? days : Math.max(sinceUpdate, days);
                    }
                }
                if (!lead) continue;
                if (!r.completed() && d.getPlannedFinish() != null && today.isAfter(d.getPlannedFinish())) {
                    late++;
                    daysLate += ChronoUnit.DAYS.between(d.getPlannedFinish(), today);
                }
                if (r.completed() && d.getActualFinish() != null && inPeriod(DesignService.startOfDay(d.getActualFinish()), from, to)) {
                    released++;
                    if (r.daysLate() <= st.slipToleranceDays()) onTime++;
                    if (r.finishSlipDays() != null) finishSlips.add(r.finishSlipDays());
                }
                Map<DelayReason, List<Instant[]>> iv = new EnumMap<>(DelayReason.class);
                for (DesignHistory.Block b : s.history().blocks()) {
                    if (b.reason() != null) iv.computeIfAbsent(b.reason(), k -> new ArrayList<>()).add(new Instant[] {b.from(), b.to()});
                }
                for (Instant[] w : licenseWaits.getOrDefault(d.getId(), List.of())) iv.computeIfAbsent(DelayReason.LICENSE, k -> new ArrayList<>()).add(w);
                for (Map.Entry<DelayReason, List<Instant[]>> x : iv.entrySet()) {
                    double days = DesignHistory.unionDays(x.getValue(), from, to);
                    blocked += days;
                    byReason.merge(x.getKey(), days, Double::sum);
                }
            }
            DelayReason top = byReason.entrySet().stream().filter(x -> x.getValue() > 0).max(Map.Entry.comparingByValue())
                    .map(Map.Entry::getKey).orElse(null);
            Double avgSlip = finishSlips.isEmpty() ? null : round(finishSlips.stream().mapToInt(Integer::intValue).average().orElse(0));
            out.add(new PersonRow(e.getValue(), accounts.contains(key), active, coActive, late, daysLate, released, onTime, avgSlip,
                    round(blocked), top, sinceUpdate, sinceUpdate != null && sinceUpdate > st.staleDays()));
        }
        out.sort(Comparator.comparingInt(PersonRow::late).reversed().thenComparing(Comparator.comparingLong(PersonRow::daysLate).reversed())
                .thenComparing(PersonRow::name));
        return out;
    }

    // ------------------------------------------------------------------ helpers

    private static boolean inPeriod(Instant at, Instant from, Instant to) {
        return !at.isBefore(from) && at.isBefore(to);
    }

    private static Double avg(List<Double> v) {
        return v.isEmpty() ? null : round(v.stream().mapToDouble(Double::doubleValue).average().orElse(0));
    }

    private static double round(double v) { return Math.round(v * 10) / 10.0; }
}
