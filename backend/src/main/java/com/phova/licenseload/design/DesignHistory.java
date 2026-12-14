package com.phova.licenseload.design;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.phova.licenseload.design.DesignEnums.DelayReason;
import com.phova.licenseload.design.DesignEnums.EventType;
import com.phova.licenseload.design.DesignEnums.Stage;

/**
 * Plain Java: plays a design's recorded changes forward to find where its time went.
 *
 * <ul>
 *   <li><b>Blocks</b>: from "blocked" to "unblocked" (or release, or now), with the reason given.</li>
 *   <li><b>Slips</b>: each time the forecast finish moved later, by how many days and why.</li>
 *   <li><b>Stage spans</b>: how long the design sat in each stage. The current stage is the first stage that
 *       applies and is not at 100%. A span that begins at an import, where the real date is unknown, is marked
 *       {@code fromKnown = false}: it lasted at least that long.</li>
 * </ul>
 */
public final class DesignHistory {
    private DesignHistory() {}

    public record Change(Instant at, EventType type, Stage stage, Double pct, DelayReason reason, LocalDate oldDate, LocalDate newDate) {
        public static Change progress(Instant at, Stage stage, double pct) { return new Change(at, EventType.PROGRESS, stage, pct, null, null, null); }
        public static Change imported(Instant at, Stage stage, double pct) { return new Change(at, EventType.IMPORTED, stage, pct, null, null, null); }
        public static Change of(Instant at, EventType type) { return new Change(at, type, null, null, null, null, null); }
        public static Change block(Instant at, DelayReason reason) { return new Change(at, EventType.BLOCKED, null, null, reason, null, null); }
        public static Change forecast(Instant at, LocalDate from, LocalDate to, DelayReason reason) {
            return new Change(at, EventType.FORECAST, null, null, reason, from, to);
        }
    }

    public record Block(DelayReason reason, Instant from, Instant to, boolean open) {
        public double days() { return Duration.between(from, to).toSeconds() / 86400.0; }
    }

    /** reason is null when the forecast moved without a reason, for example in an imported tracker. */
    public record Slip(DelayReason reason, Instant at, long days) {}

    /** fromKnown / toKnown: the start / end is a recorded date, not the moment of an import or an unrecorded jump. */
    public record Span(Stage stage, Instant from, Instant to, boolean fromKnown, boolean toKnown) {
        public boolean open() { return to == null; }
        public boolean known() { return fromKnown && toKnown && to != null; }
        public double days(Instant now) { return Duration.between(from, to == null ? now : to).toSeconds() / 86400.0; }
    }

    public record Result(List<Block> blocks, List<Slip> slips, List<Span> spans, Instant lastProgress) {
        public Span currentSpan() {
            return spans.isEmpty() || !spans.get(spans.size() - 1).open() ? null : spans.get(spans.size() - 1);
        }
    }

    /**
     * @param applicable design stages that apply to this design; the others are skipped when finding the current stage
     */
    public static Result replay(List<Change> changes, Set<Stage> applicable, Instant now) {
        List<Change> ordered = changes.stream().sorted(Comparator.comparing(Change::at)).toList();
        Map<Stage, Double> pct = new EnumMap<>(Stage.class);
        for (Stage s : Stage.DESIGN) if (applicable.contains(s)) pct.put(s, 0.0);

        List<Block> blocks = new ArrayList<>();
        List<Slip> slips = new ArrayList<>();
        List<Span> spans = new ArrayList<>();
        Block open = null;
        Span span = null;
        boolean started = false;
        boolean released = false;
        Instant lastProgress = null;

        for (Change c : ordered) {
            switch (c.type()) {
                case BLOCKED -> {
                    if (open != null) blocks.add(new Block(open.reason(), open.from(), c.at(), false));
                    open = new Block(c.reason(), c.at(), null, true);
                }
                case UNBLOCKED -> {
                    if (open != null) blocks.add(new Block(open.reason(), open.from(), c.at(), false));
                    open = null;
                }
                case FORECAST -> {
                    if (c.oldDate() != null && c.newDate() != null && c.newDate().isAfter(c.oldDate())) {
                        slips.add(new Slip(c.reason(), c.at(), ChronoUnit.DAYS.between(c.oldDate(), c.newDate())));
                    }
                }
                case RELEASED -> {
                    released = true;
                    if (open != null) blocks.add(new Block(open.reason(), open.from(), c.at(), false));
                    open = null;
                    // A release recorded properly closes the last stage through its progress first. A span still open
                    // here skipped stages whose dates were never recorded, so its end is not a real stage end.
                    span = close(spans, span, c.at(), false);
                }
                case REOPENED -> released = false;
                case STARTED -> {
                    if (!started) {
                        started = true;
                        span = move(spans, span, DesignRules.currentStage(pct), c.at(), true);
                    }
                }
                case PROGRESS, IMPORTED -> {
                    if (c.stage() == null || c.pct() == null || !pct.containsKey(c.stage())) break;
                    double before = pct.get(c.stage());
                    pct.put(c.stage(), c.pct());
                    if (c.type() == EventType.PROGRESS && c.pct() > before) lastProgress = c.at();
                    if (!started && c.pct() > 0) started = true;
                    if (started && !released) span = move(spans, span, DesignRules.currentStage(pct), c.at(), c.type() == EventType.PROGRESS);
                }
                default -> { }
            }
        }
        if (open != null) blocks.add(new Block(open.reason(), open.from(), now.isBefore(open.from()) ? open.from() : now, true));
        if (span != null) spans.add(span);
        // Spans that open and close at the same moment (several stages set to 100% at once) carry no time.
        List<Span> kept = spans.stream().filter(s -> s.open() || s.to().isAfter(s.from())).toList();
        return new Result(blocks, slips, kept, lastProgress);
    }

    private static Span close(List<Span> spans, Span span, Instant at, boolean known) {
        if (span != null) spans.add(new Span(span.stage(), span.from(), at, span.fromKnown(), known));
        return null;
    }

    private static Span move(List<Span> spans, Span span, Stage current, Instant at, boolean known) {
        if (span != null && span.stage() == current) return span;
        close(spans, span, at, known);
        return current == null ? null : new Span(current, at, null, known, false);
    }

    /** Days covered by the union of the intervals, counted only inside [from, to]. Overlaps count once. */
    public static double unionDays(List<Instant[]> intervals, Instant from, Instant to) {
        List<Instant[]> clipped = new ArrayList<>();
        for (Instant[] i : intervals) {
            Instant a = i[0].isBefore(from) ? from : i[0];
            Instant b = i[1].isAfter(to) ? to : i[1];
            if (b.isAfter(a)) clipped.add(new Instant[] {a, b});
        }
        clipped.sort(Comparator.comparing(i -> i[0]));
        long seconds = 0;
        Instant curA = null, curB = null;
        for (Instant[] i : clipped) {
            if (curB == null || i[0].isAfter(curB)) {
                if (curB != null) seconds += Duration.between(curA, curB).toSeconds();
                curA = i[0];
                curB = i[1];
            } else if (i[1].isAfter(curB)) {
                curB = i[1];
            }
        }
        if (curB != null) seconds += Duration.between(curA, curB).toSeconds();
        return seconds / 86400.0;
    }
}
