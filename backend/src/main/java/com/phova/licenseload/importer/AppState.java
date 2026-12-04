package com.phova.licenseload.importer;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Single row holding which import is the current planning data. */
@Entity
@Table(name = "app_state")
public class AppState {
    @Id
    private Short id;

    @Column(name = "active_import_id")
    private Long activeImportId;

    protected AppState() {}

    public Long getActiveImportId() { return activeImportId; }
    public void setActiveImportId(Long activeImportId) { this.activeImportId = activeImportId; }
}
