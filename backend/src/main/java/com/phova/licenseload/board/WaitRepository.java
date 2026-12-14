package com.phova.licenseload.board;

import java.time.Instant;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WaitRepository extends JpaRepository<WaitEntry, Long> {
    @Query("select w from WaitEntry w join fetch w.user join fetch w.license where w.endedAt is null order by w.since, w.id")
    List<WaitEntry> findOpen();

    @Query("select w from WaitEntry w join fetch w.user where w.license.id = :licenseId and w.endedAt is null order by w.since, w.id")
    List<WaitEntry> findOpenForLicense(@Param("licenseId") long licenseId);

    boolean existsByLicense_IdAndUser_IdAndEndedAtIsNull(Long licenseId, Long userId);

    /** Waits that started in the period, finished or not. */
    @Query("select w from WaitEntry w join fetch w.user join fetch w.license where w.since >= :from and w.since < :to order by w.since")
    List<WaitEntry> findStartedBetween(@Param("from") Instant from, @Param("to") Instant to);

    /** Waits that were going on at any time in the period. */
    @Query("select w from WaitEntry w join fetch w.license where w.since < :to and (w.endedAt is null or w.endedAt > :from)")
    List<WaitEntry> findOverlapping(@Param("from") Instant from, @Param("to") Instant to);
}
