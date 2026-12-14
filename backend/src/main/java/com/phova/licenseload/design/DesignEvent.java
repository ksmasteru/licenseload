package com.phova.licenseload.design;

import java.time.Instant;

import org.hibernate.annotations.Immutable;

import com.phova.licenseload.design.DesignEnums.DelayReason;
import com.phova.licenseload.design.DesignEnums.EventType;
import com.phova.licenseload.design.DesignEnums.Stage;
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

/** One change to a design. Append-only, enforced by a database trigger. */
@Entity
@Immutable
@Table(name = "design_event")
public class DesignEvent {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "design_id", nullable = false)
    private Long designId;

    @Column(nullable = false)
    private Instant at;

    @Column(nullable = false)
    private Instant effective;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private EventType type;

    @Enumerated(EnumType.STRING)
    private Stage stage;

    private String field;

    @Column(name = "old_value")
    private String oldValue;

    @Column(name = "new_value")
    private String newValue;

    @Enumerated(EnumType.STRING)
    private DelayReason reason;

    private String note;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private AppUser user;

    protected DesignEvent() {}

    private DesignEvent(Long designId, Instant at, Instant effective, EventType type, AppUser user) {
        this.designId = designId;
        this.at = at;
        this.effective = effective;
        this.type = type;
        this.user = user;
    }

    public static DesignEvent of(Design d, EventType type, AppUser user, Instant at, Instant effective) {
        return new DesignEvent(d.getId(), at, effective == null ? at : effective, type, user);
    }

    public DesignEvent stage(Stage s) { this.stage = s; return this; }
    public DesignEvent field(String f) { this.field = f; return this; }
    public DesignEvent values(Object from, Object to) {
        this.oldValue = from == null ? null : String.valueOf(from);
        this.newValue = to == null ? null : String.valueOf(to);
        return this;
    }
    public DesignEvent reason(DelayReason r) { this.reason = r; return this; }
    public DesignEvent note(String n) { this.note = n == null || n.isBlank() ? null : n.trim(); return this; }

    public Long getId() { return id; }
    public Long getDesignId() { return designId; }
    public Instant getAt() { return at; }
    public Instant getEffective() { return effective; }
    public EventType getType() { return type; }
    public Stage getStage() { return stage; }
    public String getField() { return field; }
    public String getOldValue() { return oldValue; }
    public String getNewValue() { return newValue; }
    public DelayReason getReason() { return reason; }
    public String getNote() { return note; }
    public AppUser getUser() { return user; }
}
