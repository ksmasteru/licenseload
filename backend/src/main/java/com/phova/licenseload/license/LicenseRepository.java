package com.phova.licenseload.license;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;

public interface LicenseRepository extends JpaRepository<License, Long> {
    List<License> findAllByOrderByCodeAsc();

    List<License> findByActiveTrueOrderByCodeAsc();

    Optional<License> findByCode(String code);

    /** Locks the license row so two people cannot take the last seat at the same moment. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select l from License l where l.id = :id")
    Optional<License> findByIdForUpdate(@Param("id") long id);
}
