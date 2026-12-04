package com.phova.licenseload.importer;

import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.config.AppProperties;
import com.phova.licenseload.config.ReferenceData;
import com.phova.licenseload.importer.ImportDtos.ImportView;
import com.phova.licenseload.importer.ImportDtos.StudiesView;
import com.phova.licenseload.importer.ImportDtos.StudyView;
import com.phova.licenseload.license.License;
import com.phova.licenseload.license.LicenseRepository;
import com.phova.licenseload.security.AuthUser;
import com.phova.licenseload.user.AppUser;
import com.phova.licenseload.user.UserRepository;

/**
 * Upload flow: preview (sheets, header row, guessed columns), then commit with the columns a person confirmed.
 * Each commit is stored as a new, unchangeable import with the file's SHA-256, and becomes the current plan.
 */
@Service
public class ImportService {
    private final IngestClient ingest;
    private final ImportBatchRepository batches;
    private final StudyRepository studies;
    private final MappingTemplateRepository templates;
    private final AppStateRepository state;
    private final LicenseRepository licenses;
    private final UserRepository users;
    private final ReferenceData reference;
    private final AppProperties props;
    private final ObjectMapper mapper;
    private final Clock clock;

    public ImportService(IngestClient ingest, ImportBatchRepository batches, StudyRepository studies, MappingTemplateRepository templates,
                         AppStateRepository state, LicenseRepository licenses, UserRepository users, ReferenceData reference,
                         AppProperties props, ObjectMapper mapper, Clock clock) {
        this.ingest = ingest;
        this.batches = batches;
        this.studies = studies;
        this.templates = templates;
        this.state = state;
        this.licenses = licenses;
        this.users = users;
        this.reference = reference;
        this.props = props;
        this.mapper = mapper;
        this.clock = clock;
    }

    /** Reads the file and proposes a column mapping, reusing the one saved for the same layout if there is one. */
    @Transactional(readOnly = true)
    public JsonNode preview(MultipartFile file, String sheet, Integer headerRow) {
        JsonNode result = ingest.parse(bytes(file), name(file), sheet, headerRow);
        for (JsonNode node : result.path("sheets")) {
            ObjectNode s = (ObjectNode) node;
            s.put("savedMapping", false);
            templates.findById(s.path("signature").asText()).ifPresent(t -> {
                List<String> headers = new ArrayList<>();
                s.path("headers").forEach(h -> headers.add(h.asText()));
                ObjectNode mapping = mapper.createObjectNode();
                t.getMapping().forEach((field, header) -> {
                    int col = headers.indexOf(header);
                    if (col >= 0) mapping.put(field, col);
                });
                if (!mapping.isEmpty()) {
                    s.set("mapping", mapping);
                    s.put("savedMapping", true);
                }
            });
        }
        return result;
    }

    @Transactional
    public ImportView commit(MultipartFile file, String sheet, int headerRow, String mappingJson, AuthUser who) {
        Map<String, Integer> mapping = readMapping(mappingJson);
        byte[] data = bytes(file);
        List<Map<String, String>> known = licenses.findAllByOrderByCodeAsc().stream()
                .map(l -> Map.of("code", l.getCode(), "name", l.getName())).toList();
        JsonNode norm = ingest.normalize(data, name(file), sheet, headerRow, mapping, known, reference.team(), reference.pumps(),
                props.hoursPerDay());

        for (JsonNode unknown : norm.path("unknownLicenses")) {
            String code = cut(unknown.path("code").asText(), 40);
            if (licenses.findByCode(code).isEmpty()) {
                licenses.save(new License(code, cut(unknown.path("name").asText(), 120), true));
            }
        }

        AppUser uploader = users.findById(who.id()).orElseThrow(() -> ApiException.notFound("User"));
        JsonNode rows = norm.path("studies");
        ImportBatch batch = batches.save(new ImportBatch(
                cut(name(file), 255), file.getSize(), sha256(data), cut(sheet, 120), headerRow,
                mapper.convertValue(norm.path("mapping"), new TypeReference<Map<String, String>>() {}),
                mapper.convertValue(norm.path("extraHeaders"), new TypeReference<List<String>>() {}),
                mapper.convertValue(norm.path("issueCounts"), new TypeReference<Map<String, Integer>>() {}),
                rows.size(), uploader, clock.instant()));

        List<Study> toSave = new ArrayList<>();
        for (JsonNode r : rows) toSave.add(study(batch, r));
        studies.saveAll(toSave);

        Map<String, String> named = mapper.convertValue(norm.path("mapping"), new TypeReference<Map<String, String>>() {});
        String signature = norm.path("signature").asText();
        Instant now = clock.instant();
        templates.findById(signature).ifPresentOrElse(t -> t.update(named, now),
                () -> templates.save(new MappingTemplate(signature, named, now)));

        AppState s = state.get();
        s.setActiveImportId(batch.getId());
        return ImportView.of(batch, batch.getId());
    }

    @Transactional(readOnly = true)
    public List<ImportView> list() {
        Long active = state.get().getActiveImportId();
        return batches.findAllNewestFirst().stream().map(b -> ImportView.of(b, active)).toList();
    }

    @Transactional
    public ImportView activate(long id) {
        ImportBatch b = batches.findById(id).orElseThrow(() -> ApiException.notFound("Import"));
        state.get().setActiveImportId(b.getId());
        return ImportView.of(b, b.getId());
    }

    /** The current plan: studies of the active import. */
    @Transactional(readOnly = true)
    public StudiesView current() {
        Long active = state.get().getActiveImportId();
        if (active == null) return new StudiesView(null, List.of());
        ImportBatch b = batches.findById(active).orElseThrow(() -> ApiException.notFound("Import"));
        b.getUploadedBy().getDisplayName(); // load the uploader while the session is open
        List<StudyView> list = studies.findByImportBatch_IdOrderByRowNumberAsc(active).stream().map(StudyView::of).toList();
        return new StudiesView(ImportView.of(b, active), list);
    }

    @Transactional(readOnly = true)
    public List<Study> currentStudies() {
        Long active = state.get().getActiveImportId();
        return active == null ? List.of() : studies.findByImportBatch_IdOrderByRowNumberAsc(active);
    }

    @Transactional(readOnly = true)
    public ImportView currentImport() {
        Long active = state.get().getActiveImportId();
        if (active == null) return null;
        return batches.findById(active).map(b -> {
            b.getUploadedBy().getDisplayName();
            return ImportView.of(b, active);
        }).orElse(null);
    }

    private Study study(ImportBatch batch, JsonNode r) {
        List<String> lics = mapper.convertValue(r.path("licenses"), new TypeReference<List<String>>() {});
        List<String> issues = mapper.convertValue(r.path("issues"), new TypeReference<List<String>>() {});
        Map<String, String> extras = new LinkedHashMap<>();
        r.path("extras").fields().forEachRemaining(e -> extras.put(e.getKey(), e.getValue().asText()));
        return new Study(batch, r.path("rowNumber").asInt(), cut(r.path("ref").asText(), 120), cutOrNull(r, "pump", 160),
                cutOrNull(r, "pumpId", 40), cutOrNull(r, "label", 255), cutOrNull(r, "description", 2000),
                cutOrNull(r, "category", 120), cutOrNull(r, "priority", 60), cutOrNull(r, "engineer", 160),
                lics == null ? List.of() : lics, cutOrNull(r, "licenseText", 255), date(r, "start"), date(r, "finish"), date(r, "due"),
                r.hasNonNull("effortDays") ? r.get("effortDays").decimalValue() : null, cutOrNull(r, "effortRaw", 60),
                cutOrNull(r, "status", 120), issues == null ? List.of() : issues, extras);
    }

    private Map<String, Integer> readMapping(String json) {
        try {
            Map<String, Integer> m = mapper.readValue(json, new TypeReference<Map<String, Integer>>() {});
            m.values().removeIf(v -> v == null || v < 0);
            return m;
        } catch (IOException e) {
            throw ApiException.badRequest("The column mapping could not be read.");
        }
    }

    private static LocalDate date(JsonNode r, String field) {
        return r.hasNonNull(field) ? LocalDate.parse(r.get(field).asText()) : null;
    }

    private static String cutOrNull(JsonNode r, String field, int max) {
        if (!r.hasNonNull(field)) return null;
        String v = r.get(field).asText();
        return v.isBlank() ? null : cut(v, max);
    }

    private static String cut(String v, int max) {
        return v == null ? null : (v.length() <= max ? v : v.substring(0, max));
    }

    private static byte[] bytes(MultipartFile file) {
        if (file == null || file.isEmpty()) throw ApiException.badRequest("Choose a file to upload.");
        try {
            return file.getBytes();
        } catch (IOException e) {
            throw ApiException.badRequest("The file could not be read.");
        }
    }

    private static String name(MultipartFile file) {
        String n = file.getOriginalFilename();
        return n == null || n.isBlank() ? "upload.xlsx" : n;
    }

    static String sha256(byte[] data) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
