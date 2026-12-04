package com.phova.licenseload.board;

import java.time.Instant;

import org.hibernate.annotations.Immutable;

import com.phova.licenseload.board.BoardEnums.EventType;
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

/** One line of the activity log. Append-only, enforced by a database trigger. */
@Entity
@Immutable
@Table(name = "board_event")
public class BoardEvent {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Instant at;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private EventType type;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private AppUser user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "license_id")
    private License license;

    private String pump;

    private String stage;

    @Column(name = "duration_seconds")
    private Long durationSeconds;

    /** Who clicked, when it was not the person concerned (a lead releasing someone's seat). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "actor_id")
    private AppUser actor;

    protected BoardEvent() {}

    public BoardEvent(Instant at, EventType type, AppUser user, License license, String pump, String stage,
                      Long durationSeconds, AppUser actor) {
        this.at = at;
        this.type = type;
        this.user = user;
        this.license = license;
        this.pump = pump;
        this.stage = stage;
        this.durationSeconds = durationSeconds;
        this.actor = actor;
    }

    public Long getId() { return id; }
    public Instant getAt() { return at; }
    public EventType getType() { return type; }
    public AppUser getUser() { return user; }
    public License getLicense() { return license; }
    public String getPump() { return pump; }
    public String getStage() { return stage; }
    public Long getDurationSeconds() { return durationSeconds; }
    public AppUser getActor() { return actor; }
}
