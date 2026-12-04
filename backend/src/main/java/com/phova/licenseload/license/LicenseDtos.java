package com.phova.licenseload.license;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class LicenseDtos {
    private LicenseDtos() {}

    public record LicenseView(long id, String code, String name, Integer seats, LicenseCalendar calendar, int reminderHours,
                              int autoReleaseHours, Integer maxRunHours, boolean active, boolean discovered) {
        public static LicenseView of(License l) {
            return new LicenseView(l.getId(), l.getCode(), l.getName(), l.getSeats(), l.getCalendar(), l.getReminderHours(),
                    l.getAutoReleaseHours(), l.getMaxRunHours(), l.isActive(), l.isDiscovered());
        }
    }

    public record LicenseRef(long id, String code, String name) {
        public static LicenseRef of(License l) { return new LicenseRef(l.getId(), l.getCode(), l.getName()); }
    }

    public record CreateLicense(@NotBlank @Size(max = 40) String code, @NotBlank @Size(max = 120) String name,
                                @Min(1) @Max(500) Integer seats, LicenseCalendar calendar) {}

    /** Fields left null are not changed. Send clearSeats=true to mark the number of seats as unknown. */
    public record UpdateLicense(@Size(max = 120) String name, @Min(1) @Max(500) Integer seats, Boolean clearSeats,
                                LicenseCalendar calendar, @Min(1) @Max(72) Integer reminderHours,
                                @Min(1) @Max(96) Integer autoReleaseHours, @Min(1) @Max(240) Integer maxRunHours,
                                Boolean clearMaxRunHours, Boolean active) {}
}
