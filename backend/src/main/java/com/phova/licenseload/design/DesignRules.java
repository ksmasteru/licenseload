package com.phova.licenseload.design;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.EnumMap;
import java.util.Map;

import com.phova.licenseload.design.DesignEnums.Health;
import com.phova.licenseload.design.DesignEnums.Stage;

/**
 * Plain Java: the tracker's status rules (Settings and DESIGN STATUS formula of the design follow-up workbook).
 *
 * <ul>
 *   <li>Progress is the weighted average of the design stage %, stages that do not apply left out.</li>
 *   <li>Planned % is the time elapsed between planned start and planned finish (straight-line plan).</li>
 *   <li>Completed when Mfg Folder is at 100% (or it does not apply and every other stage is at 100%).
 *       Then On hold, Not planned, Upcoming, Delayed, At risk, On track, checked in that order.</li>
 * </ul>
 */
public final class DesignRules {
    private DesignRules() {}

    private static final double EPS = 1e-9;

    public record Settings(double atRisk, double delayed, int slipToleranceDays, int staleDays, Map<Stage, Double> weights) {
        public static Settings defaults() {
            Map<Stage, Double> w = new EnumMap<>(Stage.class);
            w.put(Stage.CALC, 0.1); w.put(Stage.D3, 0.3); w.put(Stage.D2, 0.3); w.put(Stage.REVIEW, 0.2); w.put(Stage.MFG, 0.1);
            return new Settings(0.10, 0.25, 5, 14, w);
        }
    }

    /** Stage % map: a missing or null value means the stage does not apply. */
    public record Input(Map<Stage, Double> pct, LocalDate plannedStart, LocalDate plannedFinish, LocalDate actualStart,
                        LocalDate forecastFinish, LocalDate actualFinish, boolean onHold) {}

    /**
     * @param daysLate completed: days released after the planned finish; open: the larger of days past the planned
     *                 finish today and days the forecast finish is after it. Never negative.
     */
    public record Result(double progress, Double plannedPct, Stage stage, boolean completed, Health health,
                         Integer startSlipDays, Integer finishSlipDays, int daysLate) {}

    public static double progress(Map<Stage, Double> pct, Map<Stage, Double> weights) {
        double num = 0, den = 0;
        for (Stage s : Stage.DESIGN) {
            Double p = pct.get(s);
            if (p == null) continue;
            double w = weights.getOrDefault(s, 0.0);
            num += w * p;
            den += w;
        }
        return den <= 0 ? 0 : num / den;
    }

    public static boolean completed(Map<Stage, Double> pct, Map<Stage, Double> weights) {
        Double mfg = pct.get(Stage.MFG);
        if (mfg != null) return mfg >= 1 - EPS;
        boolean any = Stage.DESIGN.stream().anyMatch(s -> pct.get(s) != null);
        return any && progress(pct, weights) >= 1 - EPS;
    }

    /** The first design stage that applies and is not at 100%; null when the design is complete. */
    public static Stage currentStage(Map<Stage, Double> pct) {
        for (Stage s : Stage.DESIGN) {
            Double p = pct.get(s);
            if (p != null && p < 1 - EPS) return s;
        }
        return null;
    }

    public static Double plannedPct(LocalDate today, LocalDate start, LocalDate finish) {
        if (start == null || finish == null) return null;
        double span = Math.max(1, ChronoUnit.DAYS.between(start, finish));
        return Math.max(0, Math.min(1, ChronoUnit.DAYS.between(start, today) / span));
    }

    public static Result evaluate(Input in, Settings settings, LocalDate today) {
        double progress = progress(in.pct(), settings.weights());
        boolean done = completed(in.pct(), settings.weights());
        Double planned = plannedPct(today, in.plannedStart(), in.plannedFinish());
        Integer startSlip = in.plannedStart() != null && in.actualStart() != null
                ? (int) ChronoUnit.DAYS.between(in.plannedStart(), in.actualStart()) : null;
        LocalDate finish = done ? in.actualFinish() : in.forecastFinish();
        Integer finishSlip = in.plannedFinish() != null && finish != null
                ? (int) ChronoUnit.DAYS.between(in.plannedFinish(), finish) : null;

        int daysLate = 0;
        if (in.plannedFinish() != null) {
            if (done) {
                daysLate = Math.max(0, finishSlip == null ? 0 : finishSlip);
            } else {
                long pastPlan = ChronoUnit.DAYS.between(in.plannedFinish(), today);
                daysLate = (int) Math.max(0, Math.max(pastPlan, finishSlip == null ? 0 : finishSlip));
            }
        }

        Health health;
        if (done) {
            health = Health.COMPLETED;
        } else if (in.onHold()) {
            health = Health.ON_HOLD;
        } else if (in.plannedStart() == null || in.plannedFinish() == null) {
            health = Health.NOT_PLANNED;
        } else if (today.isBefore(in.plannedStart()) && progress <= EPS) {
            health = Health.UPCOMING;
        } else {
            double behind = progress - planned;
            int slip = finishSlip == null ? 0 : finishSlip;
            if (today.isAfter(in.plannedFinish()) || slip > settings.slipToleranceDays() || behind <= -settings.delayed() + EPS) {
                health = Health.DELAYED;
            } else if (slip > 0 || behind <= -settings.atRisk() + EPS) {
                health = Health.AT_RISK;
            } else {
                health = Health.ON_TRACK;
            }
        }
        return new Result(progress, planned, done ? null : currentStage(in.pct()), done, health, startSlip, finishSlip, daysLate);
    }
}
