package com.phova.licenseload.overview;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import com.phova.licenseload.license.LicenseDtos.LicenseRef;
import com.phova.licenseload.user.Role;
import com.phova.licenseload.user.UserDtos.UserRef;

public final class OverviewDtos {
    private OverviewDtos() {}

    public enum Kind { USING, WAITING }

    /** Something a person is doing right now on the license board. */
    public record Activity(Kind kind, LicenseRef license, String pump, String stage, Instant since, Integer position) {}

    /** A study planned for this week in the current workbook. */
    public record PlannedStudy(String ref, String pump, String label, List<String> licenses, LocalDate start, LocalDate finish,
                               String status) {}

    public record Person(UserRef user, Role role, List<Activity> now, List<PlannedStudy> plannedThisWeek) {}

    /** Someone the workbook plans work for this week who has no account (or whose planning name does not match). */
    public record PlannedOnly(String name, List<PlannedStudy> plannedThisWeek) {}

    public record OverviewView(Instant serverTime, LocalDate week, String planFile, List<Person> people,
                               List<PlannedOnly> plannedWithoutAccount) {}
}
