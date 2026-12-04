package com.phova.licenseload.config;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Map;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Pump catalogue, engineer IDs and the 11 workflow stages, taken from the handed-over prototype.
 * Used to turn IDs such as P-064 or E-001 in a workbook into readable names.
 */
@Component
public class ReferenceData {

    public record Reference(Map<String, String> team, Map<String, String> pumps, List<String> stages) {}

    private final Reference reference;

    public ReferenceData(ObjectMapper mapper) throws IOException {
        try (InputStream in = new ClassPathResource("reference.json").getInputStream()) {
            this.reference = mapper.readValue(in, Reference.class);
        }
    }

    public Map<String, String> team() { return reference.team(); }

    public Map<String, String> pumps() { return reference.pumps(); }

    public List<String> stages() { return reference.stages(); }

    public Reference all() { return reference; }
}
