package com.phova.licenseload.design;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.phova.licenseload.design.DesignDtos.Analysis;
import com.phova.licenseload.design.DesignDtos.DesignView;
import com.phova.licenseload.design.DesignDtos.DesignsView;
import com.phova.licenseload.design.DesignDtos.PersonRow;
import com.phova.licenseload.design.DesignDtos.ReasonRow;
import com.phova.licenseload.design.DesignDtos.StageRow;
import com.phova.licenseload.design.DesignEnums.Category;
import com.phova.licenseload.importer.IngestClient;
import com.phova.licenseload.security.AuthUser;

/** The design follow-up as an Excel file: summary with charts, the tracker as of today, people (leads only) and history. */
@Service
public class DesignReportService {
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZoneOffset.UTC);

    private final DesignService designs;
    private final DesignAnalysisService analysis;
    private final DesignRepository repo;
    private final DesignEventRepository events;
    private final IngestClient ingest;
    private final Clock clock;

    public DesignReportService(DesignService designs, DesignAnalysisService analysis, DesignRepository repo,
                               DesignEventRepository events, IngestClient ingest, Clock clock) {
        this.designs = designs;
        this.analysis = analysis;
        this.repo = repo;
        this.events = events;
        this.ingest = ingest;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public byte[] export(LocalDate from, LocalDate to, Category category, AuthUser who) {
        Analysis a = analysis.analyse(from, to, category, who);
        DesignsView list = designs.list(who);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("title", "Design follow-up" + (category == null ? "" : " (" + category.name().toLowerCase() + "s)"));
        var t = a.totals();
        body.put("headline", t.late() + " of " + t.open() + " open designs are past their planned finish, " + t.daysLate()
                + " days late in total. " + Math.round(t.blockedDays()) + " days of blocked time were recorded between "
                + a.from() + " and " + a.to() + ".");
        body.put("generatedAt", STAMP.format(clock.instant()));
        body.put("basis", "Calendar days. Status uses the tracker's rules: at risk when progress is "
                + Math.round(a.settings().atRisk() * 100) + "% behind the time-based plan, delayed at "
                + Math.round(a.settings().delayed() * 100) + "% or past the planned finish, slip tolerance "
                + a.settings().slipToleranceDays() + " days.");
        List<List<String>> facts = new ArrayList<>();
        facts.add(List.of("Period", a.from() + " to " + a.to()));
        facts.add(List.of("Recorded in the app since", a.trackedSince() == null ? "not yet (imported data only)" : STAMP.format(a.trackedSince())));
        if (list.lastImport() != null) {
            facts.add(List.of("Last tracker import", list.lastImport().fileName() + " (" + STAMP.format(list.lastImport().uploadedAt()) + ")"));
            facts.add(List.of("Import fingerprint (SHA-256)", list.lastImport().sha256()));
        }
        body.put("facts", facts);

        List<Map<String, Object>> lost = new ArrayList<>();
        for (ReasonRow r : a.reasons()) {
            lost.add(Map.of("reason", r.label(), "group", r.groupLabel(), "occurrences", r.occurrences(), "days", r.days(),
                    "avgDays", r.avgDays(), "designs", r.designs(), "slipCount", r.slipCount(), "slipDays", r.slipDays()));
        }
        body.put("timeLost", lost);

        List<Map<String, Object>> stages = new ArrayList<>();
        for (StageRow s : a.stages()) {
            Map<String, Object> m = new HashMap<>();
            m.put("stage", s.label());
            m.put("open", s.open());
            m.put("overdue", s.overdue());
            m.put("daysOverdue", s.daysOverdue());
            m.put("avgDaysInStage", s.avgKnownDays());
            m.put("avgPlannedDays", s.avgPlannedDays());
            stages.add(m);
        }
        body.put("stages", stages);

        List<Map<String, Object>> rows = new ArrayList<>();
        for (DesignView d : list.designs()) {
            if (category != null && d.category() != category) continue;
            Map<String, Object> m = new HashMap<>();
            m.put("code", d.code());
            m.put("category", d.category().name().charAt(0) + d.category().name().substring(1).toLowerCase());
            m.put("family", d.family());
            m.put("model", d.model());
            m.put("lead", d.lead());
            m.put("co", d.co());
            m.put("health", d.health().label());
            m.put("stage", d.stage() == null ? null : d.stage().label());
            m.put("progress", d.progress());
            m.put("plannedPct", d.plannedPct());
            m.put("plannedStart", str(d.plannedStart()));
            m.put("plannedFinish", str(d.plannedFinish()));
            m.put("actualStart", str(d.actualStart()));
            m.put("forecastFinish", str(d.forecastFinish()));
            m.put("actualFinish", str(d.actualFinish()));
            m.put("daysLate", d.daysLate());
            m.put("blockedReason", d.blockReason() == null ? null : d.blockReason().label());
            m.put("blockedSince", d.blockSince() == null ? null : STAMP.format(d.blockSince()));
            m.put("blockedDays", d.blockedDays());
            m.put("nextAction", d.nextAction());
            m.put("comment", d.comment());
            m.put("lastUpdate", d.lastUpdate() == null ? null : STAMP.format(d.lastUpdate()));
            rows.add(m);
        }
        body.put("designs", rows);

        if (a.allPeople()) {
            List<Map<String, Object>> people = new ArrayList<>();
            for (PersonRow p : a.people()) {
                Map<String, Object> m = new HashMap<>();
                m.put("name", p.name());
                m.put("active", p.active());
                m.put("coActive", p.coActive());
                m.put("late", p.late());
                m.put("released", p.released());
                m.put("releasedOnTime", p.releasedOnTime());
                m.put("avgSlip", p.avgSlip());
                m.put("blockedDays", p.blockedDays());
                m.put("topReason", p.topReason() == null ? null : p.topReason().label());
                m.put("daysSinceUpdate", p.daysSinceUpdate());
                people.add(m);
            }
            body.put("people", people);
        }

        Map<Long, String> codes = new HashMap<>();
        repo.findAll().forEach(d -> codes.put(d.getId(), d.getCode()));
        List<Map<String, Object>> history = new ArrayList<>();
        List<DesignEvent> all = events.findAllOrdered();
        for (int i = all.size() - 1; i >= 0; i--) {
            DesignEvent e = all.get(i);
            Map<String, Object> m = new HashMap<>();
            m.put("at", STAMP.format(e.getAt()));
            m.put("effective", STAMP.format(e.getEffective()));
            m.put("code", codes.get(e.getDesignId()));
            m.put("type", e.getType().name().charAt(0) + e.getType().name().substring(1).toLowerCase());
            m.put("stage", e.getStage() == null ? e.getField() : e.getStage().label());
            m.put("from", e.getOldValue());
            m.put("to", e.getNewValue());
            m.put("reason", e.getReason() == null ? null : e.getReason().label());
            m.put("note", e.getNote());
            m.put("by", e.getUser().getDisplayName());
            history.add(m);
        }
        body.put("events", history);
        return ingest.designsReport(body);
    }

    private static String str(LocalDate d) { return d == null ? null : d.toString(); }

}
