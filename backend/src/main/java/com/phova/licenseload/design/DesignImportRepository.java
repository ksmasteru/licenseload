package com.phova.licenseload.design;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface DesignImportRepository extends JpaRepository<DesignImport, Long> {
    List<DesignImport> findAllByOrderByUploadedAtDesc();
}
