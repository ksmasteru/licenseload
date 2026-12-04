package com.phova.licenseload.common;

import java.text.Normalizer;

public final class Names {
    private Names() {}

    /** Comparison key for names and IDs: "A. Ouzizi", "a ouzizi" and "A.OUZIZI" all give "a ouzizi". */
    public static String key(String name) {
        String n = Normalizer.normalize(name == null ? "" : name, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return n.toLowerCase().replaceAll("[^a-z0-9]+", " ").trim();
    }
}
