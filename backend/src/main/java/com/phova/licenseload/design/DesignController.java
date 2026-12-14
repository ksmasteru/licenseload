package com.phova.licenseload.design;

import java.time.LocalDate;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.phova.licenseload.design.DesignDtos.Analysis;
import com.phova.licenseload.design.DesignDtos.BlockRequest;
import com.phova.licenseload.design.DesignDtos.CreateRequest;
import com.phova.licenseload.design.DesignDtos.DesignDetail;
import com.phova.licenseload.design.DesignDtos.DesignsView;
import com.phova.licenseload.design.DesignDtos.ImportInfo;
import com.phova.licenseload.design.DesignDtos.ImportPreview;
import com.phova.licenseload.design.DesignDtos.PlanRequest;
import com.phova.licenseload.design.DesignDtos.SettingsRequest;
import com.phova.licenseload.design.DesignDtos.SettingsView;
import com.phova.licenseload.design.DesignDtos.UnblockRequest;
import com.phova.licenseload.design.DesignDtos.UpdateRequest;
import com.phova.licenseload.design.DesignEnums.Category;
import com.phova.licenseload.security.AuthUser;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/designs")
public class DesignController {
    private static final MediaType XLSX = MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    private final DesignService designs;
    private final DesignImportService imports;
    private final DesignAnalysisService analysis;
    private final DesignReportService reports;
    private final DesignImportRepository importRepo;

    public DesignController(DesignService designs, DesignImportService imports, DesignAnalysisService analysis,
                            DesignReportService reports, DesignImportRepository importRepo) {
        this.designs = designs;
        this.imports = imports;
        this.analysis = analysis;
        this.reports = reports;
        this.importRepo = importRepo;
    }

    /** Every design with its status, for everyone: the tracker is shared with the whole team. */
    @GetMapping
    public DesignsView list() {
        return designs.list(AuthUser.current());
    }

    @GetMapping("/{id}")
    public DesignDetail detail(@PathVariable long id) {
        return designs.detail(id, AuthUser.current());
    }

    /** The weekly update: stage %, forecast finish (with a reason when it moves later), next action, comment. */
    @PostMapping("/{id}/update")
    public DesignDetail update(@PathVariable long id, @Valid @RequestBody UpdateRequest body) {
        return designs.update(id, body, AuthUser.current());
    }

    @PostMapping("/{id}/block")
    public DesignDetail block(@PathVariable long id, @Valid @RequestBody BlockRequest body) {
        return designs.block(id, body, AuthUser.current());
    }

    @PostMapping("/{id}/unblock")
    public DesignDetail unblock(@PathVariable long id, @Valid @RequestBody(required = false) UnblockRequest body) {
        return designs.unblock(id, body, AuthUser.current());
    }

    @PutMapping("/{id}/plan")
    @PreAuthorize("hasAnyRole('LEAD','ADMIN')")
    public DesignDetail plan(@PathVariable long id, @Valid @RequestBody PlanRequest body) {
        return designs.plan(id, body, AuthUser.current());
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('LEAD','ADMIN')")
    public DesignDetail create(@Valid @RequestBody CreateRequest body) {
        return designs.create(body, AuthUser.current());
    }

    /** Where time goes and why. Per-person rows are for leads; engineers get their own. */
    @GetMapping("/analysis")
    public Analysis analysis(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                             @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                             @RequestParam(required = false) Category category) {
        return analysis.analyse(from, to, category, AuthUser.current());
    }

    @GetMapping("/export.xlsx")
    public ResponseEntity<byte[]> export(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                         @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                         @RequestParam(required = false) Category category) {
        byte[] file = reports.export(from, to, category, AuthUser.current());
        String name = "PHOVA_design_follow_up_" + LocalDate.now() + ".xlsx";
        return ResponseEntity.ok().contentType(XLSX)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(name).build().toString())
                .body(file);
    }

    @PostMapping(path = "/import/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('LEAD','ADMIN')")
    public ImportPreview previewImport(@RequestPart("file") MultipartFile file) {
        return imports.preview(file);
    }

    @PostMapping(path = "/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('LEAD','ADMIN')")
    public ImportInfo commitImport(@RequestPart("file") MultipartFile file) {
        return imports.commit(file, AuthUser.current());
    }

    @GetMapping("/imports")
    public List<ImportInfo> importHistory() {
        return importRepo.findAllByOrderByUploadedAtDesc().stream().map(DesignService::importInfo).toList();
    }

    @GetMapping("/settings")
    public SettingsView settings() {
        return designs.settingsView();
    }

    @PutMapping("/settings")
    @PreAuthorize("hasAnyRole('LEAD','ADMIN')")
    public SettingsView updateSettings(@Valid @RequestBody SettingsRequest body) {
        return designs.updateSettings(body);
    }
}
