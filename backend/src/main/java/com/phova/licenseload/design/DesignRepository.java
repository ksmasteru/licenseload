package com.phova.licenseload.design;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface DesignRepository extends JpaRepository<Design, Long> {
    Optional<Design> findByCodeIgnoreCase(String code);

    List<Design> findByArchivedFalseOrderByCodeAsc();
}
