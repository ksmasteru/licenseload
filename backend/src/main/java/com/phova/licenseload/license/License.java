package com.phova.licenseload.license;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "license")
public class License {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String code;

    @Column(nullable = false)
    private String name;

    /** Null when nobody has said how many seats there are. */
    private Integer seats;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private LicenseCalendar calendar = LicenseCalendar.OFFICE;

    @Column(name = "reminder_hours", nullable = false)
    private int reminderHours = 4;

    @Column(name = "auto_release_hours", nullable = false)
    private int autoReleaseHours = 5;

    @Column(name = "max_run_hours")
    private Integer maxRunHours;

    @Column(nullable = false)
    private boolean active = true;

    /** Created automatically because a workbook named a license nobody had set up. */
    @Column(nullable = false)
    private boolean discovered;

    protected License() {}

    public License(String code, String name, boolean discovered) {
        this.code = code;
        this.name = name;
        this.discovered = discovered;
    }

    /** Seats used for the board when the real number is unknown. */
    public int seatsOrOne() { return seats == null ? 1 : seats; }

    public Long getId() { return id; }
    public String getCode() { return code; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public Integer getSeats() { return seats; }
    public void setSeats(Integer seats) { this.seats = seats; }
    public LicenseCalendar getCalendar() { return calendar; }
    public void setCalendar(LicenseCalendar calendar) { this.calendar = calendar; }
    public int getReminderHours() { return reminderHours; }
    public void setReminderHours(int reminderHours) { this.reminderHours = reminderHours; }
    public int getAutoReleaseHours() { return autoReleaseHours; }
    public void setAutoReleaseHours(int autoReleaseHours) { this.autoReleaseHours = autoReleaseHours; }
    public Integer getMaxRunHours() { return maxRunHours; }
    public void setMaxRunHours(Integer maxRunHours) { this.maxRunHours = maxRunHours; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public boolean isDiscovered() { return discovered; }
    public void setDiscovered(boolean discovered) { this.discovered = discovered; }
}
