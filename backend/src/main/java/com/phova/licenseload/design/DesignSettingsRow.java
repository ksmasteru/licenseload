package com.phova.licenseload.design;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** The status rules from the tracker's Settings sheet. One row, id 1. */
@Entity
@Table(name = "design_settings")
public class DesignSettingsRow {
    @Id
    private Short id;

    @Column(name = "at_risk", nullable = false)
    private BigDecimal atRisk;

    @Column(nullable = false)
    private BigDecimal delayed;

    @Column(name = "slip_tolerance_days", nullable = false)
    private int slipToleranceDays;

    @Column(name = "stale_days", nullable = false)
    private int staleDays;

    /** Stage key (CALC, D3, D2, REVIEW, MFG) to weight. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private Map<String, Double> weights;

    @Column(name = "updated_at")
    private Instant updatedAt;

    protected DesignSettingsRow() {}

    public BigDecimal getAtRisk() { return atRisk; }
    public BigDecimal getDelayed() { return delayed; }
    public int getSlipToleranceDays() { return slipToleranceDays; }
    public int getStaleDays() { return staleDays; }
    public Map<String, Double> getWeights() { return weights; }
    public Instant getUpdatedAt() { return updatedAt; }

    public void update(BigDecimal atRisk, BigDecimal delayed, int slipToleranceDays, int staleDays, Map<String, Double> weights, Instant at) {
        this.atRisk = atRisk;
        this.delayed = delayed;
        this.slipToleranceDays = slipToleranceDays;
        this.staleDays = staleDays;
        this.weights = weights;
        this.updatedAt = at;
    }
}
