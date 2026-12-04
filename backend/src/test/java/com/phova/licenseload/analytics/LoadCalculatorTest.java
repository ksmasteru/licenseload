package com.phova.licenseload.analytics;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.phova.licenseload.analytics.LoadCalculator.Capacity;
import com.phova.licenseload.analytics.LoadCalculator.LicenseLoad;
import com.phova.licenseload.analytics.LoadCalculator.PlannedStudy;
import com.phova.licenseload.analytics.LoadCalculator.Result;
import com.phova.licenseload.analytics.LoadCalculator.State;
import com.phova.licenseload.analytics.LoadCalculator.WeekCell;

/** Uses the 12 study records from the handed-over prototype; results match the browser prototype. */
class LoadCalculatorTest {
    private static LocalDate d(String s) { return s == null ? null : LocalDate.parse(s); }

    private static PlannedStudy s(String ref, String pump, String engineer, String license, String start, String finish, Double effort) {
        return new PlannedStudy(ref, pump, pump, engineer, license == null ? List.of() : List.of(license), d(start), d(finish), effort, null);
    }

    private static final List<PlannedStudy> SAMPLE = List.of(
            s("A-001", "PHX 900", "A. OUZIZI", "RES-01", "2026-01-12", "2026-01-19", 4.0),
            s("A-002", "ME 200-400", "A. OUZIZI", "RES-01", "2026-01-19", "2026-01-19", 4.0),
            s("A-003", "PHB1_400-300-700", "A. OUZIZI", "RES-01", "2026-03-23", "2026-03-23", 4.0),
            s("A-004", "PHH3_150-125-330", null, "RES-01", "2026-03-30", "2026-04-06", 10.0),
            s("A-005", "PHB4_150-125-330", null, "RES-01", "2026-04-06", "2026-04-13", 10.0),
            s("A-006", "CFX Diffu PHB4_150-125-330", "A. OUZIZI", null, "2026-04-06", "2026-04-13", 4.0),
            s("A-016", "Diffu MSD 400-06 FEDCO", "A. OUZIZI", "RES-01", "2026-09-14", "2026-09-21", null),
            s("A-017", "Impeller MSD 400-06 FEDCO", "A. OUZIZI", "RES-01", "2026-09-07", "2026-09-14", null),
            s("A-018", "PHB3_3x6x9-C/12_1st", "A. OUZIZI", "RES-01", "2026-10-05", "2026-10-05", null),
            s("A-020", "OTC 450-50", null, "RES-04", "2026-04-13", "2026-04-20", 10.0),
            s("A-023", "OTC 350-60", "A. OUZIZI", "RES-04", "2026-06-01", "2026-06-08", 6.0),
            s("A-024", "PHX 900", "I. EL FAIZ", "RES-03", "2026-05-18", "2026-05-18", null));

    private static final List<Capacity> LICENSES = List.of(
            new Capacity("RES-01", "CFX / BladeGen", 1, false),
            new Capacity("RES-02", "SolidWorks Flow Simulation", 1, false),
            new Capacity("RES-03", "Fluent desktop", 1, false),
            new Capacity("RES-04", "Fluent HPC", 1, true));

    @Test
    void findsOverbookedAndOverlappingWeeks() {
        Result r = LoadCalculator.calculate(SAMPLE, LICENSES, null, null);
        assertEquals(d("2026-01-12"), r.weeks().get(0));
        assertEquals(d("2026-10-05"), r.weeks().get(r.weeks().size() - 1));
        LicenseLoad cfx = r.licenses().get(0);
        assertEquals(List.of(d("2026-01-19"), d("2026-04-06")), cfx.overWeeks());
        assertEquals(List.of(d("2026-09-14")), cfx.overlapWeeks());
        assertEquals(8, cfx.studyCount());
        assertEquals(3, cfx.unknownEffort());
        WeekCell jan19 = cfx.cells().stream().filter(c -> c.week().equals(d("2026-01-19"))).findFirst().orElseThrow();
        assertEquals(6.0, jan19.days());
        assertEquals(2, jan19.count());
    }

    @Test
    void alwaysOnLicenseGivesSevenDaysPerSeat() {
        LicenseLoad hpc = LoadCalculator.calculate(SAMPLE, LICENSES, null, null).licenses().get(3);
        assertEquals(7.0, hpc.capacityDays().doubleValue());
        assertTrue(hpc.overWeeks().isEmpty());
    }

    @Test
    void periodKeepsOnlyItsWeeks() {
        Result r = LoadCalculator.calculate(SAMPLE, LICENSES, d("2026-03-25"), d("2026-04-10"));
        assertEquals(3, r.weeks().size());
        assertEquals(List.of(d("2026-04-06")), r.licenses().get(0).overWeeks());
    }

    @Test
    void unknownSeatsGiveUnknownState() {
        Result r = LoadCalculator.calculate(SAMPLE, List.of(new Capacity("RES-01", "CFX", null, false)), null, null);
        assertTrue(r.licenses().get(0).cells().stream().allMatch(c -> c.state() == State.UNKNOWN));
    }

    @Test
    void weeksStartOnMonday() {
        assertEquals(d("2026-11-02"), LoadCalculator.weekOf(d("2026-11-08")));
        assertEquals(d("2026-11-09"), LoadCalculator.weekOf(d("2026-11-09")));
    }
}
