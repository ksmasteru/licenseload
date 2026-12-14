package com.phova.licenseload.design;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.EnumMap;
import java.util.Map;

import org.junit.jupiter.api.Test;

import com.phova.licenseload.design.DesignEnums.Health;
import com.phova.licenseload.design.DesignEnums.Stage;

/** Cases taken from the tracker's own rows, checked against its DESIGN STATUS column on 13 Oct 2026. */
class DesignRulesTest {
    private static final LocalDate REPORT = LocalDate.of(2026, 10, 13);
    private static final DesignRules.Settings S = DesignRules.Settings.defaults();

    private static Map<Stage, Double> pct(Double calc, Double d3, Double d2, Double review, Double mfg) {
        Map<Stage, Double> m = new EnumMap<>(Stage.class);
        if (calc != null) m.put(Stage.CALC, calc);
        if (d3 != null) m.put(Stage.D3, d3);
        if (d2 != null) m.put(Stage.D2, d2);
        if (review != null) m.put(Stage.REVIEW, review);
        if (mfg != null) m.put(Stage.MFG, mfg);
        return m;
    }

    private static DesignRules.Result eval(Map<Stage, Double> pct, String ps, String pf, String forecast, String actualFinish) {
        return DesignRules.evaluate(new DesignRules.Input(pct, LocalDate.parse(ps), LocalDate.parse(pf), null,
                forecast == null ? null : LocalDate.parse(forecast), actualFinish == null ? null : LocalDate.parse(actualFinish), false), S, REPORT);
    }

    @Test
    void weightedProgressLeavesOutStagesThatDoNotApply() {
        assertEquals(0.25, DesignRules.progress(pct(1.0, 0.5, 0.0, 0.0, 0.0), S.weights()), 1e-9);
        // OTS 8x6: calculation does not apply, 3D at 30% -> 0.3 * 0.3 / 0.9
        assertEquals(0.1, DesignRules.progress(pct(null, 0.3, 0.0, 0.0, 0.0), S.weights()), 1e-9);
    }

    @Test
    void pastPlannedFinishIsDelayed() {
        var r = eval(pct(1.0, 0.5, 0.0, 0.0, 0.0), "2026-07-15", "2026-08-15", null, null);   // V-05
        assertEquals(Health.DELAYED, r.health());
        assertEquals(Stage.D3, r.stage());
        assertEquals(59, r.daysLate());
    }

    @Test
    void notStartedYetButWorkDoneIsOnTrack() {
        var r = eval(pct(1.0, 1.0, 0.0, 0.0, 0.0), "2026-10-26", "2026-12-29", "2026-12-29", null);   // V-09
        assertEquals(Health.ON_TRACK, r.health());
    }

    @Test
    void behindTheTimeBasedPlanIsAtRisk() {
        var r = eval(pct(0.0, 0.0, 0.0, 0.0, 0.0), "2026-10-01", "2026-12-04", null, null);   // V-18: 19% elapsed, 0% done
        assertEquals(Health.AT_RISK, r.health());
    }

    @Test
    void upcomingWhenStartIsAheadAndNothingDone() {
        assertEquals(Health.UPCOMING, eval(pct(0.0, 0.0, 0.0, 0.0, 0.0), "2026-11-02", "2027-01-06", null, null).health());
    }

    @Test
    void forecastBeyondToleranceIsDelayed() {
        var r = eval(pct(1.0, 1.0, 0.5, 0.0, 0.0), "2026-09-01", "2026-12-01", "2026-12-10", null);
        assertEquals(Health.DELAYED, r.health());
        assertEquals(9, r.finishSlipDays());
        assertEquals(9, r.daysLate());
    }

    @Test
    void completedWhenMfgFolderIsDoneAndLatenessIsTheReleaseSlip() {
        var r = eval(pct(1.0, 1.0, 1.0, 1.0, 1.0), "2026-06-08", "2026-06-29", null, "2026-08-17");   // V-03
        assertTrue(r.completed());
        assertEquals(Health.COMPLETED, r.health());
        assertNull(r.stage());
        assertEquals(49, r.daysLate());
    }

    @Test
    void mfgFolderNotApplicableCompletesWhenTheRestIsDone() {
        assertTrue(DesignRules.completed(pct(1.0, 1.0, 1.0, 1.0, null), S.weights()));
        assertFalse(DesignRules.completed(pct(1.0, 1.0, 1.0, 0.9, null), S.weights()));
    }

    @Test
    void onHoldComesBeforeTheScheduleChecks() {
        var r = DesignRules.evaluate(new DesignRules.Input(pct(1.0, 0.5, 0.0, 0.0, 0.0), LocalDate.parse("2026-07-15"),
                LocalDate.parse("2026-08-15"), null, null, null, true), S, REPORT);
        assertEquals(Health.ON_HOLD, r.health());
    }
}
