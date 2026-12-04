package com.phova.licenseload.config;

import java.time.Clock;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class ClockConfig {
    /** One clock for the whole app, so tests can fix the time. */
    @Bean
    public Clock clock() {
        return Clock.systemUTC();
    }
}
