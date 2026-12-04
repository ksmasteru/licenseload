package com.phova.licenseload.board;

import java.time.Instant;

import com.phova.licenseload.license.License;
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

/** Someone who asked to be told when a busy license becomes free. Removed once they are told. */
@Entity
@Table(name = "license_watch")
public class LicenseWatch {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "license_id")
    private License license;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private AppUser user;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected LicenseWatch() {}

    public LicenseWatch(License license, AppUser user, Instant createdAt) {
        this.license = license;
        this.user = user;
        this.createdAt = createdAt;
    }

    public Long getId() { return id; }
    public License getLicense() { return license; }
    public AppUser getUser() { return user; }
}
