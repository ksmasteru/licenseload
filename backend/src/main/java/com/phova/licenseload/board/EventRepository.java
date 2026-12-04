package com.phova.licenseload.board;

import java.time.Instant;
import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface EventRepository extends JpaRepository<BoardEvent, Long> {
    @Query("select e from BoardEvent e join fetch e.user join fetch e.license left join fetch e.actor "
            + "where e.at >= :from and e.at < :to order by e.at desc, e.id desc")
    List<BoardEvent> findBetween(@Param("from") Instant from, @Param("to") Instant to, Pageable page);
}
