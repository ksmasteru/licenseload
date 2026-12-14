package com.phova.licenseload.design;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.EnumMap;
import java.util.Map;

import com.phova.licenseload.design.DesignEnums.Category;
import com.phova.licenseload.design.DesignEnums.DelayReason;
import com.phova.licenseload.design.DesignEnums.Stage;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** One valve or pump design: its plan and its current state. Every change is also written to design_event. */
@Entity
@Table(name = "design")
public class Design {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String code;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Category category;

    private String family;
    @Column(nullable = false)
    private String model;
    private String series;
    @Column(name = "lead_name")
    private String leadName;
    @Column(name = "co_name")
    private String coName;
    private String priority;

    @Column(name = "planned_start") private LocalDate plannedStart;
    @Column(name = "planned_finish") private LocalDate plannedFinish;
    @Column(name = "plan_calc") private LocalDate planCalc;
    @Column(name = "plan_d3") private LocalDate planD3;
    @Column(name = "plan_d2") private LocalDate planD2;
    @Column(name = "plan_review") private LocalDate planReview;
    @Column(name = "plan_mfg") private LocalDate planMfg;
    @Column(name = "actual_start") private LocalDate actualStart;
    @Column(name = "forecast_finish") private LocalDate forecastFinish;
    @Column(name = "actual_finish") private LocalDate actualFinish;
    @Column(name = "proto_planned") private LocalDate protoPlanned;
    @Column(name = "proto_actual") private LocalDate protoActual;

    @Column(name = "pct_calc") private BigDecimal pctCalc;
    @Column(name = "pct_d3") private BigDecimal pctD3;
    @Column(name = "pct_d2") private BigDecimal pctD2;
    @Column(name = "pct_review") private BigDecimal pctReview;
    @Column(name = "pct_mfg") private BigDecimal pctMfg;
    @Column(name = "pct_pm") private BigDecimal pctPm;
    @Column(name = "pct_rfq") private BigDecimal pctRfq;
    @Column(name = "pct_proto") private BigDecimal pctProto;

    @Enumerated(EnumType.STRING)
    @Column(name = "block_reason")
    private DelayReason blockReason;
    @Column(name = "block_since") private Instant blockSince;
    @Column(name = "block_note") private String blockNote;
    @Column(name = "next_action") private String nextAction;
    private String comment;
    @Column(name = "last_update") private Instant lastUpdate;
    @Column(name = "created_at", nullable = false, updatable = false) private Instant createdAt;
    @Column(nullable = false) private boolean archived;

    protected Design() {}

    public Design(String code, String model, Instant createdAt) {
        this.code = code;
        this.model = model;
        this.category = Category.fromCode(code);
        this.createdAt = createdAt;
    }

    /** Stage progress 0..1, or null when the stage does not apply. */
    public Double pct(Stage s) {
        BigDecimal v = switch (s) {
            case CALC -> pctCalc; case D3 -> pctD3; case D2 -> pctD2; case REVIEW -> pctReview; case MFG -> pctMfg;
            case PM -> pctPm; case RFQ -> pctRfq; case PROTO -> pctProto;
        };
        return v == null ? null : v.doubleValue();
    }

    public void setPct(Stage s, Double value) {
        BigDecimal v = value == null ? null : BigDecimal.valueOf(Math.max(0, Math.min(1, value))).setScale(4, RoundingMode.HALF_UP);
        switch (s) {
            case CALC -> pctCalc = v; case D3 -> pctD3 = v; case D2 -> pctD2 = v; case REVIEW -> pctReview = v; case MFG -> pctMfg = v;
            case PM -> pctPm = v; case RFQ -> pctRfq = v; case PROTO -> pctProto = v;
        }
    }

    public Map<Stage, Double> pcts() {
        Map<Stage, Double> m = new EnumMap<>(Stage.class);
        for (Stage s : Stage.values()) m.put(s, pct(s));
        return m;
    }

    /** Planned start of a design stage. */
    public LocalDate planStart(Stage s) {
        return switch (s) {
            case CALC -> planCalc; case D3 -> planD3; case D2 -> planD2; case REVIEW -> planReview; case MFG -> planMfg;
            default -> null;
        };
    }

    public void setPlanStart(Stage s, LocalDate d) {
        switch (s) {
            case CALC -> planCalc = d; case D3 -> planD3 = d; case D2 -> planD2 = d; case REVIEW -> planReview = d; case MFG -> planMfg = d;
            default -> { }
        }
    }

    public Long getId() { return id; }
    public String getCode() { return code; }
    public Category getCategory() { return category; }
    public void setCategory(Category category) { this.category = category; }
    public String getFamily() { return family; }
    public void setFamily(String family) { this.family = family; }
    public String getModel() { return model; }
    public void setModel(String model) { this.model = model; }
    public String getSeries() { return series; }
    public void setSeries(String series) { this.series = series; }
    public String getLeadName() { return leadName; }
    public void setLeadName(String leadName) { this.leadName = leadName; }
    public String getCoName() { return coName; }
    public void setCoName(String coName) { this.coName = coName; }
    public String getPriority() { return priority; }
    public void setPriority(String priority) { this.priority = priority; }
    public LocalDate getPlannedStart() { return plannedStart; }
    public void setPlannedStart(LocalDate plannedStart) { this.plannedStart = plannedStart; }
    public LocalDate getPlannedFinish() { return plannedFinish; }
    public void setPlannedFinish(LocalDate plannedFinish) { this.plannedFinish = plannedFinish; }
    public LocalDate getActualStart() { return actualStart; }
    public void setActualStart(LocalDate actualStart) { this.actualStart = actualStart; }
    public LocalDate getForecastFinish() { return forecastFinish; }
    public void setForecastFinish(LocalDate forecastFinish) { this.forecastFinish = forecastFinish; }
    public LocalDate getActualFinish() { return actualFinish; }
    public void setActualFinish(LocalDate actualFinish) { this.actualFinish = actualFinish; }
    public LocalDate getProtoPlanned() { return protoPlanned; }
    public void setProtoPlanned(LocalDate protoPlanned) { this.protoPlanned = protoPlanned; }
    public LocalDate getProtoActual() { return protoActual; }
    public void setProtoActual(LocalDate protoActual) { this.protoActual = protoActual; }
    public DelayReason getBlockReason() { return blockReason; }
    public Instant getBlockSince() { return blockSince; }
    public String getBlockNote() { return blockNote; }
    public void setBlock(DelayReason reason, Instant since, String note) {
        this.blockReason = reason;
        this.blockSince = since;
        this.blockNote = note;
    }
    public String getNextAction() { return nextAction; }
    public void setNextAction(String nextAction) { this.nextAction = nextAction; }
    public String getComment() { return comment; }
    public void setComment(String comment) { this.comment = comment; }
    public Instant getLastUpdate() { return lastUpdate; }
    public void setLastUpdate(Instant lastUpdate) { this.lastUpdate = lastUpdate; }
    public Instant getCreatedAt() { return createdAt; }
    public boolean isArchived() { return archived; }
    public void setArchived(boolean archived) { this.archived = archived; }
}
