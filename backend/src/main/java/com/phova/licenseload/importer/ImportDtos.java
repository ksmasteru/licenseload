package com.phova.licenseload.importer;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import com.phova.licenseload.user.UserDtos.UserRef;

public final class ImportDtos {
    private ImportDtos() {}

    public record ImportView(long id, String fileName, long fileSize, String sha256, String sheetName, int headerRow, int rowCount,
                             UserRef uploadedBy, Instant uploadedAt, Map<String, String> mapping, List<String> extraHeaders,
                             Map<String, Integer> issueCounts, boolean active) {
        public static ImportView of(ImportBatch b, Long activeId) {
            return new ImportView(b.getId(), b.getFileName(), b.getFileSize(), b.getSha256(), b.getSheetName(), b.getHeaderRow(),
                    b.getRowCount(), UserRef.of(b.getUploadedBy()), b.getUploadedAt(), b.getMapping(), b.getExtraHeaders(),
                    b.getIssueCounts(), b.getId().equals(activeId));
        }
    }

    public record StudyView(long id, int rowNumber, String ref, String pump, String pumpId, String label,
                            String description, String category, String priority, String engineer,
                            List<String> licenses, String licenseText, LocalDate start, LocalDate finish,
                            LocalDate due, BigDecimal effortDays, String effortRaw, String status, List<String> issues,
                            Map<String, String> extras) {
        public static StudyView of(Study s) {
            return new StudyView(s.getId(), s.getRowNumber(), s.getRef(), s.getPump(), s.getPumpId(), s.getLabel(),
                    s.getDescription(), s.getCategory(), s.getPriority(), s.getEngineer(),
                    s.getLicenses(), s.getLicenseText(), s.getStartDate(), s.getFinishDate(), s.getDueDate(),
                    s.getEffortDays(), s.getEffortRaw(), s.getStatus(), s.getIssues(), s.getExtras());
        }
    }

    public record StudiesView(ImportView importBatch, List<StudyView> studies) {}
}
