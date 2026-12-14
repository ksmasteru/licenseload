package com.phova.licenseload.design;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import com.phova.licenseload.design.DesignEnums.Category;
import com.phova.licenseload.design.DesignEnums.DelayReason;
import com.phova.licenseload.design.DesignEnums.EventType;
import com.phova.licenseload.design.DesignEnums.Health;
import com.phova.licenseload.design.DesignEnums.ReasonGroup;
import com.phova.licenseload.design.DesignEnums.Stage;
import com.phova.licenseload.user.UserDtos.UserRef;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class DesignDtos {
    private DesignDtos() {}

    public record StageInfo(Stage key, String label, boolean design) {}

    public record ReasonInfo(DelayReason key, String label, ReasonGroup group, String groupLabel) {}

    public record SettingsView(double atRisk, double delayed, int slipToleranceDays, int staleDays, Map<Stage, Double> weights,
                               Instant updatedAt) {}

    /** Lists and rules the pages need to label things the same way as the server. */
    public record Meta(List<StageInfo> stages, List<ReasonInfo> reasons, SettingsView settings) {}

    /**
     * A design as of now. Plan and dates come from the tracker or the app; status is worked out with the tracker's rules;
     * blocked time and time in stage come from the recorded history.
     *
     * @param pct stage key to 0..1; a stage that does not apply is absent
     * @param inStageSince when the design entered its current stage; inStageKnown is false when that is the date of
     *                     the import (the real date is earlier)
     */
    public record DesignView(long id, String code, Category category, String family, String model, String series,
                             String lead, String co, String priority,
                             LocalDate plannedStart, LocalDate plannedFinish, Map<Stage, LocalDate> planStages,
                             LocalDate actualStart, LocalDate forecastFinish, LocalDate actualFinish,
                             LocalDate protoPlanned, LocalDate protoActual,
                             Map<Stage, Double> pct, double progress, Double plannedPct, Stage stage, Health health,
                             Integer startSlipDays, Integer finishSlipDays, int daysLate,
                             DelayReason blockReason, Instant blockSince, String blockNote, double blockedDays, int timesBlocked,
                             Instant inStageSince, boolean inStageKnown, Instant lastProgress,
                             String nextAction, String comment, Instant lastUpdate, boolean stale, boolean canEdit) {}

    public record DesignsView(Instant serverTime, LocalDate today, Meta meta, List<DesignView> designs, boolean canManage,
                              List<String> myNames, ImportInfo lastImport) {}

    public record EventView(long id, Instant at, Instant effective, EventType type, Stage stage, String field, String from,
                            String to, DelayReason reason, String note, UserRef by) {}

    public record DesignDetail(DesignView design, List<EventView> history) {}

    // ------------------------------------------------------------------ requests

    /**
     * The weekly update. Only the fields that are sent are changed.
     *
     * @param pct stage key to "NA" (does not apply) or a number 0..1
     * @param forecastReason required when the forecast finish moves later
     */
    public record UpdateRequest(Map<Stage, String> pct, LocalDate forecastFinish, DelayReason forecastReason,
                                @Size(max = 500) String forecastNote, LocalDate actualStart,
                                @Size(max = 300) String nextAction, @Size(max = 1000) String comment) {}

    /** since: the day the design stopped, if earlier than today. */
    public record BlockRequest(@NotNull DelayReason reason, @Size(max = 500) String note, LocalDate since) {}

    public record UnblockRequest(@Size(max = 500) String note) {}

    /** Plan changes by a lead. A change to the planned start or finish needs a note saying why. */
    public record PlanRequest(@Size(max = 80) String family, @Size(max = 160) String model, @Size(max = 80) String series,
                              @Size(max = 120) String lead, @Size(max = 120) String co, @Size(max = 20) String priority,
                              LocalDate plannedStart, LocalDate plannedFinish, Map<Stage, LocalDate> planStages,
                              LocalDate protoPlanned, LocalDate protoActual, @Size(max = 500) String note) {}

    public record CreateRequest(@NotBlank @Size(max = 40) String code, @NotBlank @Size(max = 160) String model,
                                @Size(max = 80) String family, @Size(max = 80) String series,
                                @Size(max = 120) String lead, @Size(max = 120) String co,
                                LocalDate plannedStart, LocalDate plannedFinish, List<Stage> notApplicable) {}

    public record SettingsRequest(@DecimalMin("0.01") @DecimalMax("0.9") double atRisk, @DecimalMin("0.01") @DecimalMax("0.95") double delayed,
                                  @Min(0) @Max(60) int slipToleranceDays, @Min(1) @Max(90) int staleDays,
                                  @NotNull Map<Stage, Double> weights) {}

    // ------------------------------------------------------------------ import

    public record ImportInfo(long id, String fileName, String sha256, Instant uploadedAt, UserRef uploadedBy, int created,
                             int updated, List<String> issues) {}

    public record ImportPreview(String sheet, int designs, List<String> newCodes, List<String> existingCodes,
                                List<String> issues, List<String> namesWithoutAccount, boolean firstImport,
                                LocalDate asOf) {}

    // ------------------------------------------------------------------ analysis

    public record ReasonRow(DelayReason reason, String label, ReasonGroup group, String groupLabel, int occurrences,
                            double days, double avgDays, int designs, int openNow, int slipCount, long slipDays) {}

    /**
     * @param avgAgeDays average time the open designs have been in this stage, over the {@code ageKnown} designs whose
     *                   entry date is recorded (not those that entered before the import)
     * @param avgKnownDays average time designs took in this stage, over {@code knownCount} recorded passages
     */
    public record StageRow(Stage stage, String label, int open, int overdue, long daysOverdue, int blockedNow,
                           Double avgAgeDays, int ageKnown, Double avgKnownDays, int knownCount, Double avgPlannedDays) {}

    public record StuckRow(long id, String code, String model, String lead, Stage stage, double inStageDays, boolean inStageKnown,
                           int daysLate, Health health, DelayReason blockReason, Double blockDays, Double daysSinceProgress) {}

    public record PersonRow(String name, boolean hasAccount, int active, int coActive, int late, long daysLate, int released,
                            int releasedOnTime, Double avgSlip, double blockedDays, DelayReason topReason, Integer daysSinceUpdate,
                            boolean stale) {}

    public record Totals(int designs, int open, int late, long daysLate, int blockedNow, int stale, int released,
                         int releasedOnTime, double blockedDays, long slipDays, long slipDaysUnexplained, int notExplained) {}

    /**
     * @param people every engineer for leads; for engineers only their own row
     * @param trackedSince first change recorded in the app (not imported); time per stage is exact from then on
     */
    public record Analysis(Instant serverTime, LocalDate from, LocalDate to, Category category, Totals totals,
                           List<ReasonRow> reasons, List<StageRow> stages, List<StuckRow> stuck, List<PersonRow> people,
                           boolean allPeople, Instant trackedSince, SettingsView settings) {}
}
