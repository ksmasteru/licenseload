package com.phova.licenseload.notification;

import java.time.Instant;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface NotificationRepository extends JpaRepository<Notification, Long> {
    List<Notification> findTop50ByUser_IdOrderByCreatedAtDescIdDesc(Long userId);

    long countByUser_IdAndReadAtIsNull(Long userId);

    @Modifying
    @Query("update Notification n set n.readAt = :at where n.user.id = :userId and n.readAt is null")
    int markAllRead(@Param("userId") long userId, @Param("at") Instant at);
}
