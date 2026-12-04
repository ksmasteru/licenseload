package com.phova.licenseload.board;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface LicenseWatchRepository extends JpaRepository<LicenseWatch, Long> {
    @Query("select new com.phova.licenseload.board.WatchPair(w.license.id, w.user.id) from LicenseWatch w")
    List<WatchPair> pairs();

    @Query("select w from LicenseWatch w join fetch w.user where w.license.id = :licenseId")
    List<LicenseWatch> findForLicense(@Param("licenseId") long licenseId);

    Optional<LicenseWatch> findByLicense_IdAndUser_Id(Long licenseId, Long userId);
}
