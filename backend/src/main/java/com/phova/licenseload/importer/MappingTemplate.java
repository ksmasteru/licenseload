package com.phova.licenseload.importer;

import java.time.Instant;
import java.util.Map;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Remembers how the columns of one workbook layout were matched, so the next upload needs no clicks. */
@Entity
@Table(name = "mapping_template")
public class MappingTemplate {
    @Id
    private String signature;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private Map<String, String> mapping;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected MappingTemplate() {}

    public MappingTemplate(String signature, Map<String, String> mapping, Instant updatedAt) {
        this.signature = signature;
        this.mapping = mapping;
        this.updatedAt = updatedAt;
    }

    public void update(Map<String, String> mapping, Instant at) {
        this.mapping = mapping;
        this.updatedAt = at;
    }

    public String getSignature() { return signature; }
    public Map<String, String> getMapping() { return mapping; }
}
