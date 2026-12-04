package com.phova.licenseload.board;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SessionRepository extends JpaRepository<LicenseSession, Long> {
    @Query("select s from LicenseSession s join fetch s.user join fetch s.license where s.endedAt is null order by s.startedAt")
    List<LicenseSession> findOpen();

    @Query("select count(s) from LicenseSession s where s.license.id = :licenseId and s.endedAt is null")
    long countOpen(@Param("licenseId") long licenseId);

    boolean existsByLicense_IdAndUser_IdAndEndedAtIsNull(Long licenseId, Long userId);

    Optional<LicenseSession> findFirstByLicense_IdAndUser_IdAndEndedAtIsNull(Long licenseId, Long userId);
}
