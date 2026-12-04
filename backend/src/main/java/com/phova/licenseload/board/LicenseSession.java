package com.phova.licenseload.board;

import java.time.Instant;

import com.phova.licenseload.board.BoardEnums.EndReason;
import com.phova.licenseload.license.License;
import com.phova.licenseload.user.AppUser;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/** Someone holding a seat. Open while endedAt is null. */
@Entity
@Table(name = "license_session")
public class LicenseSession {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "license_id")
    private License license;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private AppUser user;

    @Column(nullable = false)
    private String pump;

    @Column(nullable = false)
    private String stage;

    @Column(name = "started_at", nullable = false)
    private Instant startedAt;

    /** Last time the holder said the seat is still in use. Reminders count from here. */
    @Column(name = "confirmed_at", nullable = false)
    private Instant confirmedAt;

    @Column(name = "ended_at")
    private Instant endedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "end_reason")
    private EndReason endReason;

    /** When the "still in use?" reminder was sent for the current confirmation. */
    @Column(name = "reminded_at")
    private Instant remindedAt;

    protected LicenseSession() {}

    public LicenseSession(License license, AppUser user, String pump, String stage, Instant start) {
        this.license = license;
        this.user = user;
        this.pump = pump;
        this.stage = stage;
        this.startedAt = start;
        this.confirmedAt = start;
    }

    public void end(Instant at, EndReason reason) {
        this.endedAt = at;
        this.endReason = reason;
    }

    public void confirm(Instant at) {
        this.confirmedAt = at;
        this.remindedAt = null;
    }

    public void reminded(Instant at) { this.remindedAt = at; }

    public Long getId() { return id; }
    public License getLicense() { return license; }
    public AppUser getUser() { return user; }
    public String getPump() { return pump; }
    public String getStage() { return stage; }
    public Instant getStartedAt() { return startedAt; }
    public Instant getConfirmedAt() { return confirmedAt; }
    public Instant getEndedAt() { return endedAt; }
    public EndReason getEndReason() { return endReason; }
    public Instant getRemindedAt() { return remindedAt; }
}
