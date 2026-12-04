package com.phova.licenseload.overview;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class OverviewServiceTest {
    @Test
    void namesMatchWhateverTheSpellingDetails() {
        assertEquals("a ouzizi", OverviewService.key("A. OUZIZI"));
        assertEquals("a ouzizi", OverviewService.key("a.ouzizi"));
        assertEquals("i el faiz", OverviewService.key("I. El Faïz"));
    }
}
