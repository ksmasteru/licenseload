package com.phova.licenseload.report;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class ReportServiceTest {
    @Test
    void formatsDurations() {
        assertEquals("45 min", ReportService.duration(45 * 60));
        assertEquals("2 h", ReportService.duration(2 * 3600));
        assertEquals("2 h 20 min", ReportService.duration(2 * 3600 + 20 * 60));
    }
}
