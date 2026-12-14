package com.phova.licenseload.design;

import java.time.Instant;
import java.util.List;

import org.hibernate.annotations.Immutable;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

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

/** An uploaded tracker workbook, kept as it was imported. */
@Entity
@Immutable
@Table(name = "design_import")
public class DesignImport {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "file_name", nullable = false)
    private String fileName;

    @Column(nullable = false)
    private String sha256;

    @Column(name = "sheet_name", nullable = false)
    private String sheetName;

    @Column(nullable = false)
    private int created;

    @Column(nullable = false)
    private int updated;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private List<String> issues;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "uploaded_by")
    private AppUser uploadedBy;

    @Column(name = "uploaded_at", nullable = false)
    private Instant uploadedAt;

    protected DesignImport() {}

    public DesignImport(String fileName, String sha256, String sheetName, int created, int updated, List<String> issues,
                        AppUser uploadedBy, Instant uploadedAt) {
        this.fileName = fileName;
        this.sha256 = sha256;
        this.sheetName = sheetName;
        this.created = created;
        this.updated = updated;
        this.issues = issues;
        this.uploadedBy = uploadedBy;
        this.uploadedAt = uploadedAt;
    }

    public Long getId() { return id; }
    public String getFileName() { return fileName; }
    public String getSha256() { return sha256; }
    public String getSheetName() { return sheetName; }
    public int getCreated() { return created; }
    public int getUpdated() { return updated; }
    public List<String> getIssues() { return issues; }
    public AppUser getUploadedBy() { return uploadedBy; }
    public Instant getUploadedAt() { return uploadedAt; }
}
