package com.phova.licenseload.design;

import java.io.IOException;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Consumer;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import com.fasterxml.jackson.databind.JsonNode;
import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.common.Names;
import com.phova.licenseload.design.DesignDtos.ImportInfo;
import com.phova.licenseload.design.DesignDtos.ImportPreview;
import com.phova.licenseload.design.DesignEnums.EventType;
import com.phova.licenseload.design.DesignEnums.Stage;
import com.phova.licenseload.importer.IngestClient;
import com.phova.licenseload.security.AuthUser;
import com.phova.licenseload.user.AppUser;
import com.phova.licenseload.user.UserRepository;

/**
 * Imports the design follow-up workbook. Used once to start, and later if the team still sends an updated tracker.
 * New designs are created; for designs already in the app every difference is recorded as a change by the person who
 * uploaded the file. Stage start dates in the tracker become dated history, so time per stage is known where the
 * tracker had it.
 */
@Service
public class DesignImportService {
    private static final String FROM_TRACKER = "From the tracker";

    private final IngestClient ingest;
    private final DesignRepository designs;
    private final DesignEventRepository events;
    private final DesignImportRepository imports;
    private final DesignSettingsRepository settings;
    private final UserRepository users;
    private final Clock clock;

    public DesignImportService(IngestClient ingest, DesignRepository designs, DesignEventRepository events, DesignImportRepository imports,
                               DesignSettingsRepository settings, UserRepository users, Clock clock) {
        this.ingest = ingest;
        this.designs = designs;
        this.events = events;
        this.imports = imports;
        this.settings = settings;
        this.users = users;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public ImportPreview preview(MultipartFile file) {
        JsonNode parsed = ingest.parseTracker(bytes(file), name(file));
        List<String> fresh = new ArrayList<>(), existing = new ArrayList<>();
        for (JsonNode row : parsed.path("designs")) {
            String code = row.path("code").asText();
            (designs.findByCodeIgnoreCase(code).isPresent() ? existing : fresh).add(code);
        }
        return new ImportPreview(parsed.path("sheet").asText(), parsed.path("designs").size(), fresh, existing, issues(parsed),
                namesWithoutAccount(parsed), designs.count() == 0, date(parsed, "asOf"));
    }

    @Transactional
    public ImportInfo commit(MultipartFile file, AuthUser who) {
        AppUser actor = users.findById(who.id()).filter(AppUser::isActive)
                .orElseThrow(() -> ApiException.forbidden("Your account is not active."));
        byte[] data = bytes(file);
        JsonNode parsed = ingest.parseTracker(data, name(file));
        Instant now = clock.instant();
        boolean first = designs.count() == 0;
        if (first) applySettings(parsed.path("settings"), now);
        // The tracker's own report date says how current its percentages are; without it, assume they are current.
        LocalDate reportDate = date(parsed, "asOf");
        Instant asOf = reportDate == null ? now : DesignService.startOfDay(reportDate);

        int created = 0, updated = 0;
        for (JsonNode row : parsed.path("designs")) {
            String code = row.path("code").asText().trim().toUpperCase();
            if (code.isEmpty() || row.path("model").asText().isBlank()) continue;
            var found = designs.findByCodeIgnoreCase(code);
            if (found.isEmpty()) {
                create(code, row, actor, now, asOf, name(file));
                created++;
            } else if (merge(found.get(), row, actor, now, asOf)) {
                updated++;
            }
        }
        DesignImport saved = imports.save(new DesignImport(name(file), parsed.path("sha256").asText(), parsed.path("sheet").asText(),
                created, updated, issues(parsed), actor, now));
        return DesignService.importInfo(saved);
    }

    private void create(String code, JsonNode row, AppUser actor, Instant now, Instant asOf, String fileName) {
        Design d = new Design(code, text(row, "model"), now);
        fill(d, row);
        for (Stage s : Stage.values()) d.setPct(s, pct(row, s));
        if (Stage.DESIGN.stream().allMatch(s -> d.pct(s) == null)) for (Stage s : Stage.DESIGN) d.setPct(s, 0.0);
        d.setActualStart(date(row, "actualStart"));
        d.setForecastFinish(date(row, "forecastFinish"));
        d.setActualFinish(date(row, "actualFinish"));
        d.setComment(text(row, "comment"));
        d.setNextAction(text(row, "nextAction"));
        d.setLastUpdate(asOf);
        designs.save(d);

        List<DesignEvent> out = new ArrayList<>();
        out.add(DesignEvent.of(d, EventType.IMPORTED, actor, now, now).note("Imported from " + fileName));
        if (d.getActualStart() != null) {
            out.add(DesignEvent.of(d, EventType.STARTED, actor, now, DesignService.startOfDay(d.getActualStart()))
                    .values(null, d.getActualStart()).note(FROM_TRACKER));
        }
        out.addAll(stageStarts(d, row, actor, now));
        for (Stage s : Stage.values()) {
            Double v = d.pct(s);
            if (v != null && v > 0) out.add(DesignEvent.of(d, EventType.IMPORTED, actor, now, now).stage(s).values(null, DesignService.fmtPct(v)));
        }
        if (d.getActualFinish() != null) {
            out.add(DesignEvent.of(d, EventType.RELEASED, actor, now, DesignService.startOfDay(d.getActualFinish()))
                    .values(null, d.getActualFinish()).note(FROM_TRACKER));
        }
        if (d.getForecastFinish() != null && d.getPlannedFinish() != null) {
            out.add(DesignEvent.of(d, EventType.FORECAST, actor, now, now).values(d.getPlannedFinish(), d.getForecastFinish())
                    .note(FROM_TRACKER + ", no reason given"));
        }
        if (d.getComment() != null) out.add(DesignEvent.of(d, EventType.NOTE, actor, now, now).field("comment").note(d.getComment()));
        events.saveAll(out);
    }

    /**
     * The tracker's actual stage dates are stage START dates. The day 3D starts is the day calculation was finished,
     * and so on: each date becomes "previous stage at 100%" on that day.
     */
    private List<DesignEvent> stageStarts(Design d, JsonNode row, AppUser actor, Instant now) {
        List<DesignEvent> out = new ArrayList<>();
        JsonNode actual = row.path("actualStages");
        Stage previous = null;
        for (Stage s : Stage.DESIGN) {
            if (d.pct(s) == null) continue;
            LocalDate started = date(actual, s.name());
            if (previous != null && started != null && !started.isAfter(LocalDate.ofInstant(now, java.time.ZoneOffset.UTC))
                    && d.pct(previous) != null && d.pct(previous) >= 1) {
                out.add(DesignEvent.of(d, EventType.PROGRESS, actor, now, DesignService.startOfDay(started)).stage(previous)
                        .values(null, "1").note(s.label() + " started on this day (" + FROM_TRACKER.toLowerCase() + ")"));
            }
            previous = s;
        }
        return out;
    }

    /** Records every difference between the app and the uploaded tracker. Returns whether anything changed. */
    private boolean merge(Design d, JsonNode row, AppUser actor, Instant now, Instant asOf) {
        List<DesignEvent> out = new ArrayList<>();
        String note = "From a tracker upload";
        plan(out, d, "family", d.getFamily(), text(row, "family"), d::setFamily, actor, now, note);
        plan(out, d, "model", d.getModel(), text(row, "model"), d::setModel, actor, now, note);
        plan(out, d, "series", d.getSeries(), text(row, "series"), d::setSeries, actor, now, note);
        plan(out, d, "lead", d.getLeadName(), DesignService.person(text(row, "lead")), d::setLeadName, actor, now, note);
        plan(out, d, "co", d.getCoName(), DesignService.person(text(row, "co")), d::setCoName, actor, now, note);
        plan(out, d, "planned_start", d.getPlannedStart(), date(row, "plannedStart"), d::setPlannedStart, actor, now, note);
        plan(out, d, "planned_finish", d.getPlannedFinish(), date(row, "plannedFinish"), d::setPlannedFinish, actor, now, note);
        for (Stage s : Stage.DESIGN) {
            plan(out, d, "plan_" + s.name().toLowerCase(), d.planStart(s), date(row.path("planStages"), s.name()), v -> d.setPlanStart(s, v),
                    actor, now, note);
        }
        for (Stage s : Stage.values()) {
            Double nv = pct(row, s);
            Double ov = d.pct(s);
            if (!Objects.equals(DesignService.fmtPct(ov), DesignService.fmtPct(nv))) {
                d.setPct(s, nv);
                out.add(DesignEvent.of(d, EventType.PROGRESS, actor, now, now).stage(s).values(DesignService.fmtPct(ov), DesignService.fmtPct(nv)).note(note));
            }
        }
        LocalDate start = date(row, "actualStart");
        if (start != null && !start.equals(d.getActualStart())) {
            out.add(DesignEvent.of(d, EventType.STARTED, actor, now, DesignService.startOfDay(start)).values(d.getActualStart(), start).note(note));
            d.setActualStart(start);
        }
        LocalDate forecast = date(row, "forecastFinish");
        if (forecast != null && !forecast.equals(d.getForecastFinish())) {
            LocalDate base = d.getForecastFinish() != null ? d.getForecastFinish() : d.getPlannedFinish();
            out.add(DesignEvent.of(d, EventType.FORECAST, actor, now, now).values(base, forecast).note(note + ", no reason given"));
            d.setForecastFinish(forecast);
        }
        LocalDate finish = date(row, "actualFinish");
        if (finish != null && d.getActualFinish() == null) {
            out.add(DesignEvent.of(d, EventType.RELEASED, actor, now, DesignService.startOfDay(finish)).values(null, finish).note(note));
            d.setActualFinish(finish);
            d.setBlock(null, null, null);
        }
        String comment = text(row, "comment");
        if (comment != null && !comment.equals(d.getComment())) {
            out.add(DesignEvent.of(d, EventType.NOTE, actor, now, now).field("comment").note(comment));
            d.setComment(comment);
        }
        if (out.isEmpty()) return false;
        if (d.getLastUpdate() == null || asOf.isAfter(d.getLastUpdate())) d.setLastUpdate(asOf); // keep a newer update made in the app
        events.saveAll(out);
        return true;
    }

    private static <T> void plan(List<DesignEvent> out, Design d, String field, T old, T value, Consumer<T> set, AppUser actor,
                                 Instant now, String note) {
        if (value == null || value.equals(old)) return;
        set.accept(value);
        out.add(DesignEvent.of(d, EventType.PLAN, actor, now, now).field(field).values(old, value).note(note));
    }

    private static void fill(Design d, JsonNode row) {
        d.setFamily(text(row, "family"));
        d.setSeries(text(row, "series"));
        d.setLeadName(DesignService.person(text(row, "lead")));
        d.setCoName(DesignService.person(text(row, "co")));
        d.setPriority(text(row, "priority"));
        d.setPlannedStart(date(row, "plannedStart"));
        d.setPlannedFinish(date(row, "plannedFinish"));
        for (Stage s : Stage.DESIGN) d.setPlanStart(s, date(row.path("planStages"), s.name()));
        d.setProtoPlanned(date(row, "protoPlanned"));
        d.setProtoActual(date(row, "protoActual"));
    }

    private void applySettings(JsonNode s, Instant now) {
        if (s == null || s.isMissingNode() || s.isNull() || !s.path("weights").isObject()) return;
        DesignSettingsRow row = settings.findById((short) 1).orElse(null);
        if (row == null) return;
        Map<String, Double> w = new LinkedHashMap<>();
        for (Stage st : Stage.DESIGN) w.put(st.name(), s.path("weights").path(st.name()).asDouble(row.getWeights().getOrDefault(st.name(), 0.0)));
        double atRisk = s.path("atRisk").asDouble(row.getAtRisk().doubleValue());
        double delayed = s.path("delayed").asDouble(row.getDelayed().doubleValue());
        if (delayed <= atRisk || w.values().stream().mapToDouble(Double::doubleValue).sum() <= 0) return;
        row.update(BigDecimal.valueOf(atRisk), BigDecimal.valueOf(delayed), s.path("slipToleranceDays").asInt(row.getSlipToleranceDays()),
                s.path("staleDays").asInt(row.getStaleDays()), w, now);
    }

    private List<String> namesWithoutAccount(JsonNode parsed) {
        Set<String> known = new HashSet<>();
        for (AppUser u : users.findAllByOrderByDisplayNameAsc()) {
            if (!u.isActive()) continue;
            known.add(Names.key(u.planningNameOrDisplayName()));
            known.add(Names.key(u.getDisplayName()));
        }
        Set<String> out = new LinkedHashSet<>();
        for (JsonNode row : parsed.path("designs")) {
            for (String f : List.of("lead", "co")) {
                String n = DesignService.person(text(row, f));
                if (n != null && !known.contains(Names.key(n))) out.add(n);
            }
        }
        return List.copyOf(out);
    }

    private static List<String> issues(JsonNode parsed) {
        List<String> out = new ArrayList<>();
        parsed.path("issues").forEach(i -> out.add(i.path("text").asText()));
        return out;
    }

    private static Double pct(JsonNode row, Stage s) {
        JsonNode v = row.path("pct").path(s.name());
        if (v.isNumber()) return Math.max(0, Math.min(1, v.asDouble()));
        return null;
    }

    private static String text(JsonNode row, String field) {
        JsonNode v = row.path(field);
        return v.isMissingNode() || v.isNull() || v.asText().isBlank() ? null : v.asText().trim();
    }

    private static LocalDate date(JsonNode row, String field) {
        String v = text(row, field);
        try {
            return v == null ? null : LocalDate.parse(v);
        } catch (java.time.format.DateTimeParseException e) {
            return null;
        }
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
        return n == null || n.isBlank() ? "tracker.xlsx" : n;
    }
}
