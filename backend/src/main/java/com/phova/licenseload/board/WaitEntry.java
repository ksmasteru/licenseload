package com.phova.licenseload.board;

import java.time.Instant;

import com.phova.licenseload.board.BoardEnums.WaitOutcome;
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

/** Someone blocked, waiting in line for a seat. Open while endedAt is null. */
@Entity
@Table(name = "wait_entry")
public class WaitEntry {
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

    @Column(nullable = false)
    private Instant since;

    @Column(name = "ended_at")
    private Instant endedAt;

    @Enumerated(EnumType.STRING)
    private WaitOutcome outcome;

    protected WaitEntry() {}

    public WaitEntry(License license, AppUser user, String pump, String stage, Instant since) {
        this.license = license;
        this.user = user;
        this.pump = pump;
        this.stage = stage;
        this.since = since;
    }

    public void end(Instant at, WaitOutcome outcome) {
        this.endedAt = at;
        this.outcome = outcome;
    }

    public Long getId() { return id; }
    public License getLicense() { return license; }
    public AppUser getUser() { return user; }
    public String getPump() { return pump; }
    public String getStage() { return stage; }
    public Instant getSince() { return since; }
    public Instant getEndedAt() { return endedAt; }
    public WaitOutcome getOutcome() { return outcome; }
}
