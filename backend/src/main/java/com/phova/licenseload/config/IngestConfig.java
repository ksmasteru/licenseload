package com.phova.licenseload.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

@Configuration
public class IngestConfig {
    @Bean
    public RestClient ingestRestClient(RestClient.Builder builder, AppProperties props) {
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5_000);
        factory.setReadTimeout(60_000);
        return builder.baseUrl(props.ingest().baseUrl()).requestFactory(factory).build();
    }
}
