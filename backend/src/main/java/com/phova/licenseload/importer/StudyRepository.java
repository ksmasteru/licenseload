package com.phova.licenseload.importer;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface StudyRepository extends JpaRepository<Study, Long> {
    List<Study> findByImportBatch_IdOrderByRowNumberAsc(Long importId);
}
