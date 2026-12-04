package com.phova.licenseload.notification;

import java.time.Instant;

import com.phova.licenseload.user.AppUser;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

@Entity
@Table(name = "notification")
public class Notification {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private AppUser user;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private String kind;

    @Column(nullable = false)
    private String title;

    private String body;

    private String link;

    @Column(name = "read_at")
    private Instant readAt;

    protected Notification() {}

    public Notification(AppUser user, Instant createdAt, String kind, String title, String body, String link) {
        this.user = user;
        this.createdAt = createdAt;
        this.kind = kind;
        this.title = title;
        this.body = body;
        this.link = link;
    }

    public Long getId() { return id; }
    public AppUser getUser() { return user; }
    public Instant getCreatedAt() { return createdAt; }
    public String getKind() { return kind; }
    public String getTitle() { return title; }
    public String getBody() { return body; }
    public String getLink() { return link; }
    public Instant getReadAt() { return readAt; }
    public void markRead(Instant at) { if (readAt == null) readAt = at; }
}
