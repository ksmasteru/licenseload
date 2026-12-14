package com.phova.licenseload.design;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.phova.licenseload.common.ApiException;
import com.phova.licenseload.common.Names;
import com.phova.licenseload.design.DesignDtos.BlockRequest;
import com.phova.licenseload.design.DesignDtos.CreateRequest;
import com.phova.licenseload.design.DesignDtos.DesignDetail;
import com.phova.licenseload.design.DesignDtos.DesignView;
import com.phova.licenseload.design.DesignDtos.DesignsView;
import com.phova.licenseload.design.DesignDtos.EventView;
import com.phova.licenseload.design.DesignDtos.ImportInfo;
import com.phova.licenseload.design.DesignDtos.Meta;
import com.phova.licenseload.design.DesignDtos.PlanRequest;
import com.phova.licenseload.design.DesignDtos.ReasonInfo;
import com.phova.licenseload.design.DesignDtos.SettingsRequest;
import com.phova.licenseload.design.DesignDtos.SettingsView;
import com.phova.licenseload.design.DesignDtos.StageInfo;
import com.phova.licenseload.design.DesignDtos.UnblockRequest;
import com.phova.licenseload.design.DesignDtos.UpdateRequest;
import com.phova.licenseload.design.DesignEnums.DelayReason;
import com.phova.licenseload.design.DesignEnums.EventType;
import com.phova.licenseload.design.DesignEnums.Stage;
import com.phova.licenseload.design.DesignHistory.Change;
import com.phova.licenseload.notification.NotificationService;
import com.phova.licenseload.security.AuthUser;
import com.phova.licenseload.user.AppUser;
import com.phova.licenseload.user.Role;
import com.phova.licenseload.user.UserDtos.UserRef;
import com.phova.licenseload.user.UserRepository;

/**
 * Designs from the follow-up tracker. Engineers do the weekly update here (stage %, forecast finish, next action),
 * and say when a design is blocked and why. Every change is recorded in design_event, so where the time went can be
 * worked out from the record instead of from memory.
 */
@Service
public class DesignService {
    static final int MAX_BACKDATE_DAYS = 90;

    private final DesignRepository designs;
    private final DesignEventRepository events;
    private final DesignSettingsRepository settingsRepo;
    private final DesignImportRepository importsRepo;
    private final UserRepository users;
    private final NotificationService notifications;
    private final Clock clock;

    public DesignService(DesignRepository designs, DesignEventRepository events, DesignSettingsRepository settingsRepo,
                         DesignImportRepository importsRepo, UserRepository users, NotificationService notifications, Clock clock) {
        this.designs = designs;
        this.events = events;
        this.settingsRepo = settingsRepo;
        this.importsRepo = importsRepo;
        this.users = users;
        this.notifications = notifications;
        this.clock = clock;
    }

    /** One design with its rule result and replayed history. */
    public record State(Design design, DesignRules.Result result, DesignHistory.Result history, List<DesignEvent> events) {}

    // ------------------------------------------------------------------ reading

    @Transactional(readOnly = true)
    public DesignsView list(AuthUser who) {
        AppUser me = activeUser(who);
        Instant now = clock.instant();
        DesignRules.Settings st = rules();
        Set<String> mine = myKeys(me);
        List<DesignView> list = states(designs.findByArchivedFalseOrderByCodeAsc(), now).stream()
                .map(s -> view(s, st, now, mine, who.isLeadOrAdmin())).toList();
        ImportInfo last = importsRepo.findAllByOrderByUploadedAtDesc().stream().findFirst().map(DesignService::importInfo).orElse(null);
        return new DesignsView(now, today(), meta(), list, who.isLeadOrAdmin(),
                List.copyOf(new java.util.LinkedHashSet<>(List.of(me.planningNameOrDisplayName(), me.getDisplayName()))), last);
    }

    @Transactional(readOnly = true)
    public DesignDetail detail(long id, AuthUser who) {
        AppUser me = activeUser(who);
        Design d = find(id);
        Instant now = clock.instant();
        State s = states(List.of(d), now).get(0);
        List<EventView> history = s.events().stream().map(DesignService::eventView).toList().reversed();
        return new DesignDetail(view(s, rules(), now, myKeys(me), who.isLeadOrAdmin()), history);
    }

    /** States for the given designs, with their events loaded in one query. */
    public List<State> states(List<Design> list, Instant now) {
        DesignRules.Settings st = rules();
        LocalDate today = LocalDate.ofInstant(now, ZoneOffset.UTC);
        Map<Long, List<DesignEvent>> byDesign = list.size() == 1
                ? Map.of(list.get(0).getId(), events.findForDesign(list.get(0).getId()))
                : events.findAllOrdered().stream().collect(Collectors.groupingBy(DesignEvent::getDesignId));
        List<State> out = new ArrayList<>();
        for (Design d : list) {
            List<DesignEvent> evs = byDesign.getOrDefault(d.getId(), List.of());
            DesignRules.Result r = DesignRules.evaluate(input(d), st, today);
            DesignHistory.Result h = DesignHistory.replay(changes(evs), applicable(d), now);
            out.add(new State(d, r, h, evs));
        }
        return out;
    }

    static DesignRules.Input input(Design d) {
        Map<Stage, Double> pct = new EnumMap<>(Stage.class);
        d.pcts().forEach((k, v) -> { if (v != null) pct.put(k, v); });
        return new DesignRules.Input(pct, d.getPlannedStart(), d.getPlannedFinish(), d.getActualStart(), d.getForecastFinish(),
                d.getActualFinish(), d.getBlockReason() == DelayReason.ON_HOLD);
    }

    static Set<Stage> applicable(Design d) {
        Set<Stage> s = EnumSet.noneOf(Stage.class);
        for (Stage st : Stage.DESIGN) if (d.pct(st) != null) s.add(st);
        return s;
    }

    static List<Change> changes(List<DesignEvent> evs) {
        List<Change> out = new ArrayList<>();
        for (DesignEvent e : evs) {
            switch (e.getType()) {
                case PROGRESS, IMPORTED -> {
                    Double v = parsePct(e.getNewValue());
                    if (e.getStage() != null && v != null) out.add(new Change(e.getEffective(), e.getType(), e.getStage(), v, null, null, null));
                }
                case FORECAST -> out.add(Change.forecast(e.getEffective(), date(e.getOldValue()), date(e.getNewValue()), e.getReason()));
                case BLOCKED -> out.add(Change.block(e.getEffective(), e.getReason()));
                case UNBLOCKED, RELEASED, REOPENED, STARTED -> out.add(Change.of(e.getEffective(), e.getType()));
                default -> { }
            }
        }
        return out;
    }

    DesignView view(State s, DesignRules.Settings st, Instant now, Set<String> mine, boolean manage) {
        Design d = s.design();
        DesignRules.Result r = s.result();
        DesignHistory.Result h = s.history();
        Map<Stage, Double> pct = new LinkedHashMap<>();
        for (Stage stage : Stage.values()) if (d.pct(stage) != null) pct.put(stage, d.pct(stage));
        Map<Stage, LocalDate> plan = new LinkedHashMap<>();
        for (Stage stage : Stage.DESIGN) if (d.planStart(stage) != null) plan.put(stage, d.planStart(stage));
        double blocked = h.blocks().stream().mapToDouble(DesignHistory.Block::days).sum();
        DesignHistory.Span cur = h.currentSpan();
        boolean inStage = cur != null && cur.stage() == r.stage();
        boolean stale = !r.completed() && (d.getLastUpdate() == null
                || Duration.between(d.getLastUpdate(), now).toDays() > st.staleDays());
        return new DesignView(d.getId(), d.getCode(), d.getCategory(), d.getFamily(), d.getModel(), d.getSeries(),
                d.getLeadName(), d.getCoName(), d.getPriority(), d.getPlannedStart(), d.getPlannedFinish(), plan,
                d.getActualStart(), d.getForecastFinish(), d.getActualFinish(), d.getProtoPlanned(), d.getProtoActual(),
                pct, round(r.progress()), r.plannedPct() == null ? null : round(r.plannedPct()), r.stage(), r.health(),
                r.startSlipDays(), r.finishSlipDays(), r.daysLate(),
                d.getBlockReason(), d.getBlockSince(), d.getBlockNote(), round(blocked), h.blocks().size(),
                inStage ? cur.from() : null, inStage && cur.fromKnown(), h.lastProgress(),
                d.getNextAction(), d.getComment(), d.getLastUpdate(), stale, manage || isMine(d, mine));
    }

    // ------------------------------------------------------------------ changing

    @Transactional
    public DesignDetail update(long id, UpdateRequest req, AuthUser who) {
        AppUser actor = activeUser(who);
        Design d = editable(id, actor, who);
        Instant now = clock.instant();
        LocalDate today = today();
        DesignRules.Settings st = rules();
        boolean wasDone = DesignRules.completed(input(d).pct(), st.weights());
        List<DesignEvent> out = new ArrayList<>();

        if (req.pct() != null) {
            for (Map.Entry<Stage, String> e : req.pct().entrySet()) {
                if (e.getKey() == null || e.getValue() == null) continue;
                Double nv = "NA".equalsIgnoreCase(e.getValue().trim()) ? null : parsePct(e.getValue());
                if (nv == null && !"NA".equalsIgnoreCase(e.getValue().trim())) {
                    throw ApiException.badRequest("Progress for " + e.getKey().label() + " must be 0 to 100%, or NA.");
                }
                Double ov = d.pct(e.getKey());
                if (!Objects.equals(fmtPct(ov), fmtPct(nv))) {
                    d.setPct(e.getKey(), nv);
                    out.add(DesignEvent.of(d, EventType.PROGRESS, actor, now, now).stage(e.getKey()).values(fmtPct(ov), fmtPct(nv)));
                }
            }
            if (Stage.DESIGN.stream().allMatch(s -> d.pct(s) == null)) {
                throw ApiException.badRequest("At least one design stage must apply.");
            }
        }

        if (req.actualStart() != null && !req.actualStart().equals(d.getActualStart())) {
            if (req.actualStart().isAfter(today)) throw ApiException.badRequest("The actual start cannot be in the future.");
            out.add(DesignEvent.of(d, EventType.STARTED, actor, now, startOfDay(req.actualStart())).values(d.getActualStart(), req.actualStart()));
            d.setActualStart(req.actualStart());
        } else if (d.getActualStart() == null && DesignRules.progress(input(d).pct(), st.weights()) > 0) {
            out.add(DesignEvent.of(d, EventType.STARTED, actor, now, now).values(null, today));
            d.setActualStart(today);
        }

        if (req.forecastFinish() != null && !req.forecastFinish().equals(d.getForecastFinish())) {
            LocalDate base = d.getForecastFinish() != null ? d.getForecastFinish() : d.getPlannedFinish();
            boolean later = base != null && req.forecastFinish().isAfter(base);
            String note = blankToNull(req.forecastNote());
            if (later && req.forecastReason() == null) throw ApiException.badRequest("Say why the finish moves later.");
            if (later && req.forecastReason() == DelayReason.OTHER && note == null) {
                throw ApiException.badRequest("Describe why the finish moves later.");
            }
            out.add(DesignEvent.of(d, EventType.FORECAST, actor, now, now).values(base, req.forecastFinish())
                    .reason(later ? req.forecastReason() : null).note(note));
            d.setForecastFinish(req.forecastFinish());
        }

        boolean isDone = DesignRules.completed(input(d).pct(), st.weights());
        if (isDone && !wasDone) {
            out.add(DesignEvent.of(d, EventType.RELEASED, actor, now, now).values(null, today));
            d.setActualFinish(today);
            d.setBlock(null, null, null);
        } else if (!isDone && wasDone) {
            out.add(DesignEvent.of(d, EventType.REOPENED, actor, now, now).values(d.getActualFinish(), null));
            d.setActualFinish(null);
        }

        String next = req.nextAction() == null ? null : req.nextAction().trim();
        if (next != null && !next.equals(Objects.toString(d.getNextAction(), ""))) {
            out.add(DesignEvent.of(d, EventType.NOTE, actor, now, now).field("next_action").note(next));
            d.setNextAction(blankToNull(next));
        }
        String comment = req.comment() == null ? null : req.comment().trim();
        if (comment != null && !comment.equals(Objects.toString(d.getComment(), ""))) {
            out.add(DesignEvent.of(d, EventType.NOTE, actor, now, now).field("comment").note(comment));
            d.setComment(blankToNull(comment));
        }
        if (out.isEmpty()) out.add(DesignEvent.of(d, EventType.NOTE, actor, now, now).field("checked").note("Checked: no change this week."));
        d.setLastUpdate(now);
        events.saveAll(out);
        return detail(id, who);
    }

    @Transactional
    public DesignDetail block(long id, BlockRequest req, AuthUser who) {
        AppUser actor = activeUser(who);
        Design d = editable(id, actor, who);
        Instant now = clock.instant();
        String note = blankToNull(req.note());
        if (req.reason() == DelayReason.OTHER && note == null) throw ApiException.badRequest("Describe what is blocking the design.");
        if (DesignRules.completed(input(d).pct(), rules().weights())) throw ApiException.conflict("This design is released.");
        Instant since = now;
        if (req.since() != null) {
            if (req.since().isAfter(today())) throw ApiException.badRequest("The date it stopped cannot be in the future.");
            if (req.since().isBefore(today().minusDays(MAX_BACKDATE_DAYS))) {
                throw ApiException.badRequest("The date it stopped can be at most " + MAX_BACKDATE_DAYS + " days ago.");
            }
            since = req.since().equals(today()) ? now : startOfDay(req.since());
        }
        if (d.getBlockSince() != null && since.isBefore(d.getBlockSince())) {
            throw ApiException.badRequest("It is already recorded as blocked since " + LocalDate.ofInstant(d.getBlockSince(), ZoneOffset.UTC)
                    + "; the new reason can start on that day or later.");
        }
        events.save(DesignEvent.of(d, EventType.BLOCKED, actor, now, since).reason(req.reason()).note(note));
        d.setBlock(req.reason(), since, note);
        d.setLastUpdate(now);

        String body = req.reason().label() + (note == null ? "" : ": " + note);
        for (AppUser lead : users.findAllByOrderByDisplayNameAsc()) {
            if (lead.isActive() && lead.getRole() == Role.LEAD && !lead.getId().equals(actor.getId())) {
                notifications.notify(lead, "DESIGN_BLOCKED", d.getCode() + " " + d.getModel() + " is blocked", body, "/designs?open=" + d.getId());
            }
        }
        return detail(id, who);
    }

    @Transactional
    public DesignDetail unblock(long id, UnblockRequest req, AuthUser who) {
        AppUser actor = activeUser(who);
        Design d = editable(id, actor, who);
        if (d.getBlockReason() == null) throw ApiException.conflict("This design is not blocked.");
        Instant now = clock.instant();
        events.save(DesignEvent.of(d, EventType.UNBLOCKED, actor, now, now).reason(d.getBlockReason()).note(req == null ? null : req.note()));
        d.setBlock(null, null, null);
        d.setLastUpdate(now);
        return detail(id, who);
    }

    @Transactional
    public DesignDetail plan(long id, PlanRequest req, AuthUser who) {
        AppUser actor = activeUser(who);
        Design d = find(id);
        Instant now = clock.instant();
        String note = blankToNull(req.note());
        boolean baseline = (req.plannedStart() != null && !req.plannedStart().equals(d.getPlannedStart()) && d.getPlannedStart() != null)
                || (req.plannedFinish() != null && !req.plannedFinish().equals(d.getPlannedFinish()) && d.getPlannedFinish() != null);
        if (baseline && note == null) throw ApiException.badRequest("Say why the planned start or finish changes.");
        LocalDate ps = req.plannedStart() != null ? req.plannedStart() : d.getPlannedStart();
        LocalDate pf = req.plannedFinish() != null ? req.plannedFinish() : d.getPlannedFinish();
        if (ps != null && pf != null && pf.isBefore(ps)) throw ApiException.badRequest("The planned finish is before the planned start.");

        List<DesignEvent> out = new ArrayList<>();
        out.addAll(text(d, "family", d.getFamily(), req.family(), d::setFamily, actor, now, note));
        if (req.model() != null && !req.model().isBlank()) out.addAll(text(d, "model", d.getModel(), req.model(), d::setModel, actor, now, note));
        out.addAll(text(d, "series", d.getSeries(), req.series(), d::setSeries, actor, now, note));
        out.addAll(text(d, "lead", d.getLeadName(), person(req.lead()), d::setLeadName, actor, now, note));
        out.addAll(text(d, "co", d.getCoName(), person(req.co()), d::setCoName, actor, now, note));
        out.addAll(text(d, "priority", d.getPriority(), req.priority(), d::setPriority, actor, now, note));
        out.addAll(day(d, "planned_start", d.getPlannedStart(), req.plannedStart(), d::setPlannedStart, actor, now, note));
        out.addAll(day(d, "planned_finish", d.getPlannedFinish(), req.plannedFinish(), d::setPlannedFinish, actor, now, note));
        out.addAll(day(d, "proto_planned", d.getProtoPlanned(), req.protoPlanned(), d::setProtoPlanned, actor, now, note));
        out.addAll(day(d, "proto_actual", d.getProtoActual(), req.protoActual(), d::setProtoActual, actor, now, note));
        if (req.planStages() != null) {
            for (Map.Entry<Stage, LocalDate> e : req.planStages().entrySet()) {
                if (e.getKey() == null || !e.getKey().isDesign()) continue;
                Stage s = e.getKey();
                out.addAll(day(d, "plan_" + s.name().toLowerCase(), d.planStart(s), e.getValue(), v -> d.setPlanStart(s, v), actor, now, note));
            }
        }
        events.saveAll(out);
        return detail(id, who);
    }

    @Transactional
    public DesignDetail create(CreateRequest req, AuthUser who) {
        AppUser actor = activeUser(who);
        String code = req.code().trim().toUpperCase();
        if (designs.findByCodeIgnoreCase(code).isPresent()) throw ApiException.conflict("A design with ID " + code + " already exists.");
        if (req.plannedStart() != null && req.plannedFinish() != null && req.plannedFinish().isBefore(req.plannedStart())) {
            throw ApiException.badRequest("The planned finish is before the planned start.");
        }
        Instant now = clock.instant();
        Design d = new Design(code, req.model().trim(), now);
        d.setFamily(blankToNull(req.family()));
        d.setSeries(blankToNull(req.series()));
        d.setLeadName(person(req.lead()));
        d.setCoName(person(req.co()));
        d.setPlannedStart(req.plannedStart());
        d.setPlannedFinish(req.plannedFinish());
        Set<Stage> na = req.notApplicable() == null ? Set.of() : Set.copyOf(req.notApplicable());
        for (Stage s : Stage.values()) d.setPct(s, na.contains(s) ? null : 0.0);
        if (Stage.DESIGN.stream().allMatch(s -> d.pct(s) == null)) throw ApiException.badRequest("At least one design stage must apply.");
        d.setLastUpdate(now);
        designs.save(d);
        events.save(DesignEvent.of(d, EventType.CREATED, actor, now, now).note("Added in the app"));
        return detail(d.getId(), who);
    }

    // ------------------------------------------------------------------ settings

    public DesignRules.Settings rules() {
        DesignSettingsRow row = settingsRepo.findById((short) 1).orElse(null);
        if (row == null) return DesignRules.Settings.defaults();
        Map<Stage, Double> w = new EnumMap<>(Stage.class);
        row.getWeights().forEach((k, v) -> {
            try {
                w.put(Stage.valueOf(k), v);
            } catch (IllegalArgumentException ignored) {
                // a stage that no longer exists
            }
        });
        return new DesignRules.Settings(row.getAtRisk().doubleValue(), row.getDelayed().doubleValue(), row.getSlipToleranceDays(),
                row.getStaleDays(), w);
    }

    public SettingsView settingsView() {
        DesignRules.Settings s = rules();
        Instant updated = settingsRepo.findById((short) 1).map(DesignSettingsRow::getUpdatedAt).orElse(null);
        return new SettingsView(s.atRisk(), s.delayed(), s.slipToleranceDays(), s.staleDays(), s.weights(), updated);
    }

    @Transactional
    public SettingsView updateSettings(SettingsRequest req) {
        if (req.delayed() <= req.atRisk()) throw ApiException.badRequest("The delayed threshold must be larger than the at-risk threshold.");
        Map<String, Double> w = new LinkedHashMap<>();
        for (Stage s : Stage.DESIGN) {
            Double v = req.weights().get(s);
            if (v == null || v < 0 || v > 1) throw ApiException.badRequest("Give each design stage a weight between 0 and 100%.");
            w.put(s.name(), v);
        }
        if (w.values().stream().mapToDouble(Double::doubleValue).sum() <= 0) throw ApiException.badRequest("The weights cannot all be zero.");
        DesignSettingsRow row = settingsRepo.findById((short) 1).orElseThrow();
        row.update(java.math.BigDecimal.valueOf(req.atRisk()), java.math.BigDecimal.valueOf(req.delayed()), req.slipToleranceDays(),
                req.staleDays(), w, clock.instant());
        return settingsView();
    }

    public Meta meta() {
        List<StageInfo> stages = Arrays.stream(Stage.values()).map(s -> new StageInfo(s, s.label(), s.isDesign())).toList();
        List<ReasonInfo> reasons = Arrays.stream(DelayReason.values())
                .map(r -> new ReasonInfo(r, r.label(), r.group(), r.group().label())).toList();
        return new Meta(stages, reasons, settingsView());
    }

    // ------------------------------------------------------------------ helpers

    Set<String> myKeys(AppUser me) {
        // The planning name is usually the display name itself, so the two keys are often the same.
        return new java.util.HashSet<>(List.of(Names.key(me.planningNameOrDisplayName()), Names.key(me.getDisplayName())));
    }

    static boolean isMine(Design d, Set<String> mine) {
        return (d.getLeadName() != null && mine.contains(Names.key(d.getLeadName())))
                || (d.getCoName() != null && mine.contains(Names.key(d.getCoName())));
    }

    private Design editable(long id, AppUser actor, AuthUser who) {
        Design d = find(id);
        if (!who.isLeadOrAdmin() && !isMine(d, myKeys(actor))) {
            throw ApiException.forbidden("Only the design lead, the co-designer or a lead can update " + d.getCode() + ".");
        }
        return d;
    }

    private Design find(long id) {
        return designs.findById(id).orElseThrow(() -> ApiException.notFound("Design"));
    }

    private AppUser activeUser(AuthUser who) {
        return users.findById(who.id()).filter(AppUser::isActive).orElseThrow(() -> ApiException.forbidden("Your account is not active."));
    }

    LocalDate today() { return LocalDate.now(clock.withZone(ZoneOffset.UTC)); }

    static Instant startOfDay(LocalDate d) { return d.atStartOfDay(ZoneOffset.UTC).toInstant(); }

    /** "0.8", "80", "80%" give 0.8; null when it is not a number between 0 and 100%. */
    static Double parsePct(String v) {
        if (v == null || v.isBlank()) return null;
        String s = v.trim();
        boolean percent = s.endsWith("%");
        try {
            double x = Double.parseDouble(percent ? s.substring(0, s.length() - 1).trim() : s);
            if (percent || x > 1) x = x / 100.0;
            return x < 0 || x > 1 ? null : x;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    static String fmtPct(Double v) {
        if (v == null) return "NA";
        return java.math.BigDecimal.valueOf(v).setScale(4, java.math.RoundingMode.HALF_UP).stripTrailingZeros().toPlainString();
    }

    private static LocalDate date(String v) {
        try {
            return v == null ? null : LocalDate.parse(v);
        } catch (java.time.format.DateTimeParseException e) {
            return null;
        }
    }

    static String blankToNull(String s) { return s == null || s.isBlank() ? null : s.trim(); }

    /** "NA" or blank in the co-designer column means nobody. */
    static String person(String s) {
        String v = blankToNull(s);
        return v == null || v.equalsIgnoreCase("NA") || v.equalsIgnoreCase("N/A") ? null : v;
    }

    private static double round(double v) { return Math.round(v * 1000) / 1000.0; }

    private List<DesignEvent> text(Design d, String field, String old, String value, java.util.function.Consumer<String> set,
                                   AppUser actor, Instant now, String note) {
        if (value == null) return List.of();
        String v = blankToNull(value);
        if (Objects.equals(old, v)) return List.of();
        set.accept(v);
        return List.of(DesignEvent.of(d, EventType.PLAN, actor, now, now).field(field).values(old, v).note(note));
    }

    private List<DesignEvent> day(Design d, String field, LocalDate old, LocalDate value, java.util.function.Consumer<LocalDate> set,
                                  AppUser actor, Instant now, String note) {
        if (value == null || value.equals(old)) return List.of();
        set.accept(value);
        return List.of(DesignEvent.of(d, EventType.PLAN, actor, now, now).field(field).values(old, value).note(note));
    }

    static EventView eventView(DesignEvent e) {
        return new EventView(e.getId(), e.getAt(), e.getEffective(), e.getType(), e.getStage(), e.getField(), e.getOldValue(),
                e.getNewValue(), e.getReason(), e.getNote(), UserRef.of(e.getUser()));
    }

    static ImportInfo importInfo(DesignImport i) {
        return new ImportInfo(i.getId(), i.getFileName(), i.getSha256(), i.getUploadedAt(), UserRef.of(i.getUploadedBy()),
                i.getCreated(), i.getUpdated(), i.getIssues());
    }
}
