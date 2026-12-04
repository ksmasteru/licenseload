package com.phova.licenseload.importer;

import java.time.Instant;
import java.util.List;
import java.util.Map;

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

/** One uploaded workbook, kept exactly as imported. Append-only. */
@Entity
@Immutable
@Table(name = "import_batch")
public class ImportBatch {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "file_name", nullable = false)
    private String fileName;

    @Column(name = "file_size", nullable = false)
    private long fileSize;

    @Column(nullable = false, columnDefinition = "char(64)")
    private String sha256;

    @Column(name = "sheet_name", nullable = false)
    private String sheetName;

    @Column(name = "header_row", nullable = false)
    private int headerRow;

    /** Field key to the column name it was read from, e.g. engineer: "Ingénieur". */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private Map<String, String> mapping;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "extra_headers", nullable = false, columnDefinition = "jsonb")
    private List<String> extraHeaders;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "issue_counts", nullable = false, columnDefinition = "jsonb")
    private Map<String, Integer> issueCounts;

    @Column(name = "row_count", nullable = false)
    private int rowCount;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "uploaded_by")
    private AppUser uploadedBy;

    @Column(name = "uploaded_at", nullable = false)
    private Instant uploadedAt;

    protected ImportBatch() {}

    public ImportBatch(String fileName, long fileSize, String sha256, String sheetName, int headerRow, Map<String, String> mapping,
                       List<String> extraHeaders, Map<String, Integer> issueCounts, int rowCount, AppUser uploadedBy, Instant uploadedAt) {
        this.fileName = fileName;
        this.fileSize = fileSize;
        this.sha256 = sha256;
        this.sheetName = sheetName;
        this.headerRow = headerRow;
        this.mapping = mapping;
        this.extraHeaders = extraHeaders;
        this.issueCounts = issueCounts;
        this.rowCount = rowCount;
        this.uploadedBy = uploadedBy;
        this.uploadedAt = uploadedAt;
    }

    public Long getId() { return id; }
    public String getFileName() { return fileName; }
    public long getFileSize() { return fileSize; }
    public String getSha256() { return sha256; }
    public String getSheetName() { return sheetName; }
    public int getHeaderRow() { return headerRow; }
    public Map<String, String> getMapping() { return mapping; }
    public List<String> getExtraHeaders() { return extraHeaders; }
    public Map<String, Integer> getIssueCounts() { return issueCounts; }
    public int getRowCount() { return rowCount; }
    public AppUser getUploadedBy() { return uploadedBy; }
    public Instant getUploadedAt() { return uploadedAt; }
}
