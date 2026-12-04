package com.phova.licenseload.overview;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.phova.licenseload.overview.OverviewDtos.OverviewView;

@RestController
@RequestMapping("/api/overview")
public class OverviewController {
    private final OverviewService overview;

    public OverviewController(OverviewService overview) {
        this.overview = overview;
    }

    /** Everyone's current license use and place in line, with the studies planned for them this week. */
    @GetMapping
    public OverviewView get() {
        return overview.overview();
    }
}
