package com.phova.licenseload.importer;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import org.hibernate.annotations.Immutable;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/** One planned study (one row of the workbook) after the columns were matched. */
@Entity
@Immutable
@Table(name = "study")
public class Study {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "import_id")
    private ImportBatch importBatch;

    @Column(name = "row_number", nullable = false)
    private int rowNumber;

    @Column(nullable = false)
    private String ref;

    private String pump;

    @Column(name = "pump_id")
    private String pumpId;

    private String label;
    private String description;
    private String category;
    private String priority;
    private String engineer;

    /** License codes, e.g. ["RES-01"]. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private List<String> licenses;

    @Column(name = "license_text")
    private String licenseText;

    @Column(name = "start_date")
    private LocalDate startDate;

    @Column(name = "finish_date")
    private LocalDate finishDate;

    @Column(name = "due_date")
    private LocalDate dueDate;

    @Column(name = "effort_days")
    private BigDecimal effortDays;

    @Column(name = "effort_raw")
    private String effortRaw;

    private String status;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private List<String> issues;

    /** Columns that were not matched to a field, kept as they were. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private Map<String, String> extras;

    protected Study() {}

    public Study(ImportBatch importBatch, int rowNumber, String ref, String pump, String pumpId, String label,
                 String description, String category, String priority, String engineer,
                 List<String> licenses, String licenseText, LocalDate startDate, LocalDate finishDate,
                 LocalDate dueDate, BigDecimal effortDays, String effortRaw, String status, List<String> issues,
                 Map<String, String> extras) {
        this.importBatch = importBatch;
        this.rowNumber = rowNumber;
        this.ref = ref;
        this.pump = pump;
        this.pumpId = pumpId;
        this.label = label;
        this.description = description;
        this.category = category;
        this.priority = priority;
        this.engineer = engineer;
        this.licenses = licenses;
        this.licenseText = licenseText;
        this.startDate = startDate;
        this.finishDate = finishDate;
        this.dueDate = dueDate;
        this.effortDays = effortDays;
        this.effortRaw = effortRaw;
        this.status = status;
        this.issues = issues;
        this.extras = extras;
    }

    public Long getId() { return id; }
    public int getRowNumber() { return rowNumber; }
    public String getRef() { return ref; }
    public String getPump() { return pump; }
    public String getPumpId() { return pumpId; }
    public String getLabel() { return label; }
    public String getDescription() { return description; }
    public String getCategory() { return category; }
    public String getPriority() { return priority; }
    public String getEngineer() { return engineer; }
    public List<String> getLicenses() { return licenses; }
    public String getLicenseText() { return licenseText; }
    public LocalDate getStartDate() { return startDate; }
    public LocalDate getFinishDate() { return finishDate; }
    public LocalDate getDueDate() { return dueDate; }
    public BigDecimal getEffortDays() { return effortDays; }
    public String getEffortRaw() { return effortRaw; }
    public String getStatus() { return status; }
    public List<String> getIssues() { return issues; }
    public Map<String, String> getExtras() { return extras; }
}
