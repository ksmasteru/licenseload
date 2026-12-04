package com.phova.licenseload.importer;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface ImportBatchRepository extends JpaRepository<ImportBatch, Long> {
    @Query("select b from ImportBatch b join fetch b.uploadedBy order by b.uploadedAt desc")
    List<ImportBatch> findAllNewestFirst();
}
