package com.phova.licenseload.importer;

import java.util.List;

import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.fasterxml.jackson.databind.JsonNode;
import com.phova.licenseload.config.AppProperties;
import com.phova.licenseload.config.ReferenceData;
import com.phova.licenseload.importer.ImportDtos.ImportView;
import com.phova.licenseload.importer.ImportDtos.StudiesView;
import com.phova.licenseload.security.AuthUser;

@RestController
@RequestMapping("/api")
public class ImportController {
    private final ImportService imports;
    private final ReferenceData reference;
    private final AppProperties props;

    public ImportController(ImportService imports, ReferenceData reference, AppProperties props) {
        this.imports = imports;
        this.reference = reference;
        this.props = props;
    }

    @PostMapping(path = "/imports/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('LEAD','ADMIN')")
    public JsonNode preview(@RequestPart("file") MultipartFile file,
                            @RequestParam(required = false) String sheet,
                            @RequestParam(required = false) Integer headerRow) {
        return imports.preview(file, sheet, headerRow);
    }

    @PostMapping(path = "/imports", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('LEAD','ADMIN')")
    public ImportView commit(@RequestPart("file") MultipartFile file, @RequestParam String sheet, @RequestParam int headerRow,
                             @RequestParam String mapping) {
        return imports.commit(file, sheet, headerRow, mapping, AuthUser.current());
    }

    @GetMapping("/imports")
    public List<ImportView> list() {
        return imports.list();
    }

    @PostMapping("/imports/{id}/activate")
    @PreAuthorize("hasAnyRole('LEAD','ADMIN')")
    public ImportView activate(@PathVariable long id) {
        return imports.activate(id);
    }

    @GetMapping("/studies")
    public StudiesView studies() {
        return imports.current();
    }

    public record ReferenceView(java.util.Map<String, String> team, java.util.Map<String, String> pumps, List<String> stages,
                                double hoursPerDay) {}

    @GetMapping("/reference")
    public ReferenceView reference() {
        return new ReferenceView(reference.team(), reference.pumps(), reference.stages(), props.hoursPerDay());
    }
}
