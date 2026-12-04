package com.phova.licenseload.analytics;

import java.time.LocalDate;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.phova.licenseload.analytics.AnalyticsService.LoadView;
import com.phova.licenseload.analytics.AnalyticsService.WaitSummary;

@RestController
@RequestMapping("/api/analytics")
public class AnalyticsController {
    private final AnalyticsService analytics;

    public AnalyticsController(AnalyticsService analytics) {
        this.analytics = analytics;
    }

    /** Planned weekly load per license from the current workbook. Without dates, the plan's whole span. */
    @GetMapping("/load")
    public LoadView load(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                         @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return analytics.load(from, to);
    }

    /** Time lost waiting for licenses on the board. Without dates, the last 90 days. */
    @GetMapping("/waits")
    public WaitSummary waits(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                             @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return analytics.waits(from, to);
    }
}
