package com.phova.licenseload.importer;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AppStateRepository extends JpaRepository<AppState, Short> {
    default AppState get() {
        return findById((short) 1).orElseThrow(() -> new IllegalStateException("app_state row is missing"));
    }
}
