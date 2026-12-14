package com.phova.licenseload.design;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.time.LocalDate;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.phova.licenseload.design.DesignEnums.DelayReason;
import com.phova.licenseload.design.DesignEnums.EventType;
import com.phova.licenseload.design.DesignEnums.Stage;
import com.phova.licenseload.design.DesignHistory.Change;

class DesignHistoryTest {
    private static final Set<Stage> ALL = EnumSet.copyOf(Stage.DESIGN);

    private static Instant day(String d) { return LocalDate.parse(d).atStartOfDay(java.time.ZoneOffset.UTC).toInstant(); }

    @Test
    void datedStageStartsGiveKnownTimeInStageAndImportKeepsTheCurrentStage() {
        // P-01: started 1 Apr 2025, 3D started 13 Nov 2025, 2D 9 Apr 2026, review 22 Oct 2026, imported 11 Dec 2026.
        Instant imported = day("2026-12-11");
        var r = DesignHistory.replay(List.of(
                Change.of(day("2025-04-01"), EventType.STARTED),
                Change.progress(day("2025-11-13"), Stage.CALC, 1),
                Change.progress(day("2026-04-09"), Stage.D3, 1),
                Change.progress(day("2026-10-22"), Stage.D2, 1),
                Change.imported(imported, Stage.CALC, 1), Change.imported(imported, Stage.D3, 1),
                Change.imported(imported, Stage.D2, 1), Change.imported(imported, Stage.REVIEW, 0.8)), ALL, imported);
        var cur = r.currentSpan();
        assertEquals(Stage.REVIEW, cur.stage());
        assertTrue(cur.fromKnown());
        assertEquals(50, cur.days(imported), 1e-9);
        var d3 = r.spans().stream().filter(s -> s.stage() == Stage.D3).findFirst().orElseThrow();
        assertTrue(d3.known());
        assertEquals(147, d3.days(imported), 1e-9);
    }

    @Test
    void importWithoutStageDatesGivesAnAtLeastSpan() {
        Instant imported = day("2026-12-11");
        var r = DesignHistory.replay(List.of(
                Change.of(day("2026-08-10"), EventType.STARTED),
                Change.imported(imported, Stage.CALC, 1), Change.imported(imported, Stage.D3, 1),
                Change.imported(imported, Stage.D2, 1)), ALL, imported.plusSeconds(86400 * 3));
        var cur = r.currentSpan();
        assertEquals(Stage.REVIEW, cur.stage());
        assertFalse(cur.fromKnown());
        // Calculation "lasted" until the import only because nothing was recorded in between: not a known duration.
        assertTrue(r.spans().stream().noneMatch(DesignHistory.Span::known));
    }

    @Test
    void releaseWithoutStageHistoryIsNotAStageDuration() {
        var r = DesignHistory.replay(List.of(Change.of(day("2026-04-27"), EventType.STARTED), Change.of(day("2026-06-18"), EventType.RELEASED)),
                ALL, day("2026-12-11"));
        assertTrue(r.spans().stream().noneMatch(DesignHistory.Span::known));
        assertTrue(r.currentSpan() == null);
    }

    @Test
    void blocksAddUpWithTheirReasonsAndAnOpenBlockCountsToNow() {
        var r = DesignHistory.replay(List.of(
                Change.block(day("2026-08-01"), DelayReason.DESIGN_REVIEW),
                Change.of(day("2026-08-21"), EventType.UNBLOCKED),
                Change.block(day("2026-09-01"), DelayReason.ABSENCE),
                Change.block(day("2026-09-05"), DelayReason.DESIGN_REVIEW)), ALL, day("2026-09-15"));
        assertEquals(3, r.blocks().size());
        assertEquals(20, r.blocks().get(0).days(), 1e-9);
        assertEquals(4, r.blocks().get(1).days(), 1e-9);
        assertTrue(r.blocks().get(2).open());
        assertEquals(10, r.blocks().get(2).days(), 1e-9);
    }

    @Test
    void onlyLaterForecastsAreSlips() {
        var r = DesignHistory.replay(List.of(
                Change.forecast(day("2026-09-01"), LocalDate.parse("2026-09-07"), LocalDate.parse("2026-10-05"), DelayReason.DESIGN_REVIEW),
                Change.forecast(day("2026-09-20"), LocalDate.parse("2026-10-05"), LocalDate.parse("2026-09-30"), null)), ALL, day("2026-10-01"));
        assertEquals(1, r.slips().size());
        assertEquals(28, r.slips().get(0).days());
    }

    @Test
    void unionCountsOverlapsOnceAndClipsToThePeriod() {
        double d = DesignHistory.unionDays(List.of(
                new Instant[] {day("2026-01-01"), day("2026-01-11")},
                new Instant[] {day("2026-01-05"), day("2026-01-15")},
                new Instant[] {day("2026-02-01"), day("2026-02-03")}), day("2026-01-03"), day("2026-02-02"));
        assertEquals(12 + 1, d, 1e-9);
    }
}
