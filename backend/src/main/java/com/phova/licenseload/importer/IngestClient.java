package com.phova.licenseload.importer;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.client.ClientHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.phova.licenseload.common.ApiException;

/** Talks to the Python ingest service, which reads workbooks and writes Excel reports. */
@Component
public class IngestClient {
    private final RestClient rest;
    private final ObjectMapper mapper;

    public IngestClient(RestClient ingestRestClient, ObjectMapper mapper) {
        this.rest = ingestRestClient;
        this.mapper = mapper;
    }

    public JsonNode parse(byte[] data, String filename, String sheet, Integer headerRow) {
        MultiValueMap<String, Object> parts = new LinkedMultiValueMap<>();
        parts.add("file", file(data, filename));
        if (sheet != null && headerRow != null) {
            parts.add("sheet", sheet);
            parts.add("header_row", String.valueOf(headerRow));
        }
        return call(() -> rest.post().uri("/parse").contentType(MediaType.MULTIPART_FORM_DATA).body(parts)
                .retrieve().onStatus(HttpStatusCode::isError, this::fail).body(JsonNode.class));
    }

    public JsonNode normalize(byte[] data, String filename, String sheet, int headerRow, Map<String, Integer> mapping,
                              List<Map<String, String>> licenses, Map<String, String> team, Map<String, String> pumps,
                              double hoursPerDay) {
        MultiValueMap<String, Object> parts = new LinkedMultiValueMap<>();
        parts.add("file", file(data, filename));
        parts.add("sheet", sheet);
        parts.add("header_row", String.valueOf(headerRow));
        parts.add("mapping", json(mapping));
        parts.add("licenses", json(licenses));
        parts.add("team", json(team));
        parts.add("pumps", json(pumps));
        parts.add("hours_per_day", String.valueOf(hoursPerDay));
        return call(() -> rest.post().uri("/normalize").contentType(MediaType.MULTIPART_FORM_DATA).body(parts)
                .retrieve().onStatus(HttpStatusCode::isError, this::fail).body(JsonNode.class));
    }

    /** Reads a design follow-up workbook: one row per design, with stage progress and dates. */
    public JsonNode parseTracker(byte[] data, String filename) {
        MultiValueMap<String, Object> parts = new LinkedMultiValueMap<>();
        parts.add("file", file(data, filename));
        return call(() -> rest.post().uri("/tracker/parse").contentType(MediaType.MULTIPART_FORM_DATA).body(parts)
                .retrieve().onStatus(HttpStatusCode::isError, this::fail).body(JsonNode.class));
    }

    public byte[] designsReport(Map<String, Object> body) {
        return call(() -> rest.post().uri("/report/designs").contentType(MediaType.APPLICATION_JSON).body(body)
                .retrieve().onStatus(HttpStatusCode::isError, this::fail).body(byte[].class));
    }

    public byte[] capacityReport(Map<String, Object> body) {
        return call(() -> rest.post().uri("/report/capacity").contentType(MediaType.APPLICATION_JSON).body(body)
                .retrieve().onStatus(HttpStatusCode::isError, this::fail).body(byte[].class));
    }

    private interface Call<T> { T run(); }

    private <T> T call(Call<T> call) {
        try {
            return call.run();
        } catch (ResourceAccessException e) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "The file reading service is not reachable. Try again in a minute.");
        }
    }

    private void fail(org.springframework.http.HttpRequest request, ClientHttpResponse response) throws IOException {
        String detail = "The file could not be read.";
        try {
            JsonNode body = mapper.readTree(new String(response.getBody().readAllBytes(), StandardCharsets.UTF_8));
            if (body.hasNonNull("detail") && body.get("detail").isTextual()) detail = body.get("detail").asText();
        } catch (IOException ignored) {
            // keep the generic message
        }
        HttpStatus status = response.getStatusCode().is4xxClientError() ? HttpStatus.UNPROCESSABLE_ENTITY : HttpStatus.BAD_GATEWAY;
        throw new ApiException(status, detail);
    }

    private static ByteArrayResource file(byte[] data, String filename) {
        return new ByteArrayResource(data) {
            @Override
            public String getFilename() { return filename; }
        };
    }

    private String json(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
